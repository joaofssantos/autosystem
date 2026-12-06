import { Prisma, type PrismaClient, type TipoOsItem } from '@prisma/client';
import { hasPermission, type FonteLimite, type LimiteEfetivo, type LimitesEfetivos, type Role } from '@oficina/shared';

import { BusinessRuleError } from '../../lib/errors.js';

// Limites de desconto (W1-8). O desconto é gravado como fração (0–1); os limites são em % (0–100).
// Vale o menor entre as fontes preenchidas (oficina, usuário, cliente); o dono não é limitado.

export type QuemGrava = { id: string; role: string };

/** W2-9 / D-W29-3: passar do limite de desconto é a permissão nomeada `desconto:acima-limite` (hoje: dono). */
export const podeDescontoAcimaDoLimite = (quem: QuemGrava): boolean =>
  hasPermission(quem.role as Role, 'desconto:acima-limite');

type Colunas = { limiteDescontoPecas: Prisma.Decimal | null; limiteDescontoServicos: Prisma.Decimal | null } | null;

const SELECT = { limiteDescontoPecas: true, limiteDescontoServicos: true } as const;
const NOME_FONTE: Record<FonteLimite, string> = {
  oficina: 'limite da oficina',
  usuario: 'limite do usuário',
  cliente: 'limite do cliente',
};

function menor(...limites: LimiteEfetivo[]): LimiteEfetivo {
  return limites.reduce<LimiteEfetivo>((m, l) => (l && (!m || l.limite < m.limite) ? l : m), null);
}

export async function limitesEfetivos(
  db: Prisma.TransactionClient | PrismaClient,
  quem: QuemGrava,
  /** Nulo: venda de balcão sem cliente (fonte "cliente" não se aplica). */
  clienteId: string | null,
): Promise<LimitesEfetivos> {
  if (podeDescontoAcimaDoLimite(quem)) return { pecas: null, servicos: null, geral: null };

  const [oficina, usuario, cliente] = await Promise.all([
    db.configuracao.findFirst({ select: SELECT }),
    db.usuario.findFirst({ where: { clerkId: quem.id, deletedAt: null }, select: SELECT }),
    clienteId ? db.cliente.findFirst({ where: { id: clienteId }, select: SELECT }) : Promise.resolve(null),
  ]);
  const fontes: Array<[FonteLimite, Colunas]> = [
    ['oficina', oficina],
    ['usuario', usuario],
    ['cliente', cliente],
  ];
  const por = (coluna: keyof NonNullable<Colunas>) =>
    menor(
      ...fontes.map(([fonte, c]): LimiteEfetivo => {
        const v = c?.[coluna];
        return v == null ? null : { limite: v.toNumber(), fonte };
      }),
    );

  const pecas = por('limiteDescontoPecas');
  const servicos = por('limiteDescontoServicos');
  // Desconto geral da OS: incide sobre peças e serviços juntos, então vale o menor dos dois.
  return { pecas, servicos, geral: menor(pecas, servicos) };
}

export function assegurar(desconto: Prisma.Decimal, limite: LimiteEfetivo, onde: string) {
  if (!limite) return;
  const pct = desconto.mul(100);
  if (pct.lte(limite.limite)) return;
  const br = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  throw new BusinessRuleError(
    `Desconto de ${br(pct.toNumber())}% ${onde} acima do limite de ${br(limite.limite)}% (${NOME_FONTE[limite.fonte]})`,
  );
}

/** Peça fornecida pelo cliente não entra na regra (não é cobrada). */
export function assegurarDescontoItem(
  limites: LimitesEfetivos,
  item: { tipo: TipoOsItem; desconto: Prisma.Decimal; fornecidoPeloCliente: boolean },
) {
  if (item.tipo !== 'PECA') return assegurar(item.desconto, limites.servicos, 'em serviços');
  if (!item.fornecidoPeloCliente) assegurar(item.desconto, limites.pecas, 'em peças');
}

export function assegurarDescontoGeral(limites: LimitesEfetivos, desconto: Prisma.Decimal) {
  assegurar(desconto, limites.geral, 'geral da OS');
}

// Desconto EFETIVO (item + geral): (bruto − líquido) / bruto, por peças e por serviços. Os dois descontos
// se acumulam (10% + 10% = 19%), então o teto também vale para o resultado.

type Efetivo = Prisma.Decimal;
type Retrato = { geral: Prisma.Decimal; pecas: Efetivo[]; servicos: Efetivo[] };

/** Efetivo atual, em duas visões: só itens aprovados (o total de hoje) e todos (o orçamento inteiro). */
async function retratoEfetivo(tx: Prisma.TransactionClient, osId: string): Promise<Retrato> {
  const [{ desconto: geral }, itens] = await Promise.all([
    tx.ordemServico.findUniqueOrThrow({ where: { id: osId }, select: { desconto: true } }),
    tx.osItem.findMany({ where: { ordemServicoId: osId } }),
  ]);
  const um = new Prisma.Decimal(1);
  const efetivo = (lista: typeof itens): Efetivo => {
    let bruto = new Prisma.Decimal(0);
    let liquido = new Prisma.Decimal(0);
    for (const i of lista) {
      if (i.tipo === 'PECA' && i.fornecidoPeloCliente) continue;
      const valor = i.precoUnitario.mul(i.quantidade);
      bruto = bruto.add(valor);
      liquido = liquido.add(valor.mul(um.minus(i.desconto)));
    }
    // Sem nada cobrado, a base de comparação é o próprio desconto geral.
    return bruto.isZero() ? geral : um.minus(liquido.mul(um.minus(geral)).div(bruto));
  };
  const visoes = (peca: boolean) => {
    const doTipo = itens.filter((i) => (i.tipo === 'PECA') === peca);
    return [efetivo(doTipo.filter((i) => i.aprovado)), efetivo(doTipo)];
  };
  return { geral, pecas: visoes(true), servicos: visoes(false) };
}

/**
 * Executa uma gravação da equipe e recusa (422, desfazendo a transação) se ela AUMENTAR o desconto
 * efetivo para além do limite. Não é retroativo. Sem desconto geral não há acúmulo: cada item já é
 * checado sozinho.
 */
export async function comTetoEfetivo<T>(
  tx: Prisma.TransactionClient,
  quem: QuemGrava,
  osId: string,
  gravar: () => Promise<T>,
): Promise<T> {
  if (podeDescontoAcimaDoLimite(quem)) return gravar();
  const { clienteId } = await tx.ordemServico.findUniqueOrThrow({ where: { id: osId }, select: { clienteId: true } });
  const limites = await limitesEfetivos(tx, quem, clienteId);
  if (!limites.geral) return gravar();

  const antes = await retratoEfetivo(tx, osId);
  const resultado = await gravar();
  const depois = await retratoEfetivo(tx, osId);
  if (depois.geral.isZero()) return resultado;

  for (const [tipo, onde] of [
    ['pecas', 'em peças'],
    ['servicos', 'em serviços'],
  ] as const) {
    depois[tipo].forEach((valor, visao) => {
      if (valor.toDecimalPlaces(8).gt(antes[tipo][visao]!.toDecimalPlaces(8))) {
        assegurar(valor, limites[tipo], `${onde} (efetivo: item + geral)`);
      }
    });
  }
  return resultado;
}
