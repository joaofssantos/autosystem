import { Prisma, type PrismaClient, type TipoOsItem } from '@prisma/client';
import type { FonteLimite, LimiteEfetivo, LimitesEfetivos } from '@oficina/shared';

import { BusinessRuleError } from '../../lib/errors.js';

// Limites de desconto (W1-8). O desconto é gravado como fração (0–1); os limites são em % (0–100).
// Vale o menor entre as fontes preenchidas (oficina, usuário, cliente); o dono não é limitado.

export type QuemGrava = { id: string; role: string };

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
  clienteId: string,
): Promise<LimitesEfetivos> {
  if (quem.role === 'owner') return { pecas: null, servicos: null, geral: null };

  const [oficina, usuario, cliente] = await Promise.all([
    db.configuracao.findFirst({ select: SELECT }),
    db.usuario.findFirst({ where: { clerkId: quem.id, deletedAt: null }, select: SELECT }),
    db.cliente.findFirst({ where: { id: clienteId }, select: SELECT }),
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

function assegurar(desconto: Prisma.Decimal, limite: LimiteEfetivo, onde: string) {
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
