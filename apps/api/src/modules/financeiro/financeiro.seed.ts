import { Prisma, type PrismaClient, type TipoFormaPagamento } from '@prisma/client';

// Contas e formas de pagamento padrão (specs/financeiro-minimo R8). Idempotente: procura por nome
// (registros não removidos) e só cria o que falta — não sobrescreve ajustes feitos pelo usuário.

const CONTAS = [
  { nome: 'Caixa', tipo: 'CAIXA' as const },
  { nome: 'Conta Corrente', tipo: 'BANCO' as const },
];

type FormaPadrao = {
  nome: string;
  tipo: TipoFormaPagamento;
  conta: 'Caixa' | 'Conta Corrente';
  maxParcelas: number;
  diasPrimeiroVencimento: number;
  intervaloDias: number;
  baixaAutomatica: boolean;
};

const FORMAS: FormaPadrao[] = [
  { nome: 'Dinheiro', tipo: 'DINHEIRO', conta: 'Caixa', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: true },
  { nome: 'PIX', tipo: 'PIX', conta: 'Conta Corrente', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: true },
  { nome: 'Cartão de Débito', tipo: 'DEBITO', conta: 'Conta Corrente', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: true },
  { nome: 'Cartão de Crédito', tipo: 'CREDITO', conta: 'Conta Corrente', maxParcelas: 12, diasPrimeiroVencimento: 30, intervaloDias: 30, baixaAutomatica: false },
  { nome: 'Boleto', tipo: 'BOLETO', conta: 'Conta Corrente', maxParcelas: 6, diasPrimeiroVencimento: 30, intervaloDias: 30, baixaAutomatica: false },
  { nome: 'Transferência', tipo: 'TRANSFERENCIA', conta: 'Conta Corrente', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: true },
];

/** Marcação estável da categoria cujas contas pagas não entram no CF dos indicadores (a comissão entra pela data de geração). */
export const CHAVE_COMISSAO = 'COMISSAO_FUNCIONARIO';
/** Compra de peças: no DRE em competência fica fora do CSMV porque o CMV já cobre a peça vendida (K1, W2-6). */
export const CHAVE_FORNECEDOR_PECAS = 'FORNECEDOR_PECAS';
/** Imposto pago: no DRE em competência fica fora das despesas quando há alíquota (o estimado cobre) (K1, W2-6). */
export const CHAVE_IMPOSTOS = 'IMPOSTOS';

const CHAVE_PADRAO: Record<string, string> = {
  'Comissão funcionário': CHAVE_COMISSAO,
  Fornecedor: CHAVE_FORNECEDOR_PECAS,
  Impostos: CHAVE_IMPOSTOS,
};

const CATEGORIAS = [
  { titulo: 'Custo fixo', cor: '#1565c0', natureza: 'FIXA', tipoGasto: 'CUSTO' },
  { titulo: 'Custo variável', cor: '#00897b', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' },
  { titulo: 'Despesa administrativa', cor: '#6a1b9a', natureza: 'FIXA', tipoGasto: 'DESPESA' },
  { titulo: 'Fornecedor', cor: '#ef6c00', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' },
  { titulo: 'Impostos', cor: '#c62828', natureza: 'VARIAVEL', tipoGasto: 'DESPESA' },
  { titulo: 'Comissão funcionário', cor: '#2e7d32', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' },
] as const;

export async function seedFinanceiroPadrao(prisma: PrismaClient, createdBy = 'seed') {
  const contaIds = new Map<string, string>();
  for (const c of CONTAS) {
    const existente = await prisma.contaFinanceira.findFirst({ where: { nome: c.nome, deletedAt: null } });
    const conta =
      existente ??
      (await prisma.contaFinanceira.create({
        data: { nome: c.nome, tipo: c.tipo, saldoInicial: new Prisma.Decimal(0), createdBy },
      }));
    contaIds.set(c.nome, conta.id);
  }

  let criadas = 0;
  for (const f of FORMAS) {
    const existente = await prisma.formaPagamento.findFirst({
      where: { nome: { equals: f.nome, mode: 'insensitive' }, deletedAt: null },
    });
    if (existente) continue;
    await prisma.formaPagamento.create({
      data: {
        nome: f.nome,
        tipo: f.tipo,
        contaDestinoId: contaIds.get(f.conta) ?? null,
        tarifa: new Prisma.Decimal(0),
        maxParcelas: f.maxParcelas,
        diasPrimeiroVencimento: f.diasPrimeiroVencimento,
        intervaloDias: f.intervaloDias,
        baixaAutomatica: f.baixaAutomatica,
        createdBy,
      },
    });
    criadas += 1;
  }

  // Só um tenant NOVO (nenhuma categoria, nem excluída) recebe as marcações de sistema (comissões, fornecedor e impostos). Em tenant existente o
  // seed nunca cria nem altera a marcação: a escolha do dono (renomear, trocar, desmarcar) é preservada.
  const tenantNovo = (await prisma.categoriaFinanceira.count()) === 0;
  for (const c of CATEGORIAS) {
    // Inclui as excluídas na busca: o seed não recria uma categoria que o usuário removeu.
    const existente = await prisma.categoriaFinanceira.findFirst({
      where: { titulo: { equals: c.titulo, mode: 'insensitive' } },
    });
    if (existente) continue;
    const chave = tenantNovo ? CHAVE_PADRAO[c.titulo] : undefined;
    // Grupo do DRE (W2-7): mesma regra conservadora do backfill (variável ou de custo → operacional); a administrativa é óbvia.
    // Fornecedor e Impostos (K1) também nascem OPERACIONAL, como no legado: em competência a marca já os exclui pela chave,
    // e no caixa eles entram como custo (sem grupo cairiam em "Sem classificação" e gerariam aviso já no tenant novo).
    const grupoDre = c.natureza === 'VARIAVEL' || c.tipoGasto === 'CUSTO' ? 'OPERACIONAL' : c.titulo === 'Despesa administrativa' ? 'ADMINISTRATIVA' : null;
    await prisma.categoriaFinanceira.create({
      data: { ...c, tipo: 'DESPESA', grupoDre, createdBy, ...(chave ? { chaveSistema: chave } : {}) },
    });
  }

  return { contas: CONTAS.length, formas: FORMAS.length, formasCriadas: criadas };
}
