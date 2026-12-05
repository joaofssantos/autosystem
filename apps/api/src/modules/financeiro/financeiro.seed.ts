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

  return { contas: CONTAS.length, formas: FORMAS.length, formasCriadas: criadas };
}
