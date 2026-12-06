import { Prisma, type PrismaClient } from '@prisma/client';
import {
  type AgendarPreventiva,
  type ListarPreventivasQuery,
  type PreventivaDto,
} from '@oficina/shared';

import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import { addMeses, dataSP, deveLembrar, montarMensagemPreventiva, venceu } from './preventiva.regras.js';

type Db = Prisma.TransactionClient | PrismaClient;
type Quem = { id: string; role: string };

const ABERTAS = ['PENDENTE', 'LEMBRADA'] as const;
const VIVAS = ['PENDENTE', 'LEMBRADA', 'AGENDADA'] as const;

const INCLUDE = {
  cliente: { select: { id: true, nome: true, telefone: true, whatsapp: true } },
  veiculo: { select: { id: true, placa: true, marca: true, modelo: true, km: true } },
} satisfies Prisma.PreventivaInclude;

type PreventivaComRelacoes = Prisma.PreventivaGetPayload<{ include: typeof INCLUDE }>;

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function dto(p: PreventivaComRelacoes, hoje: string): PreventivaDto {
  const dataPrevista = dia(p.dataPrevista);
  return {
    id: p.id,
    situacao: p.situacao,
    descricao: p.descricao,
    dataPrevista,
    kmPrevisto: p.kmPrevisto,
    lembreteEnviadoEm: p.lembreteEnviadoEm ? p.lembreteEnviadoEm.toISOString() : null,
    agendamentoId: p.agendamentoId,
    ordemServicoId: p.ordemServicoId,
    atrasada: (ABERTAS as readonly string[]).includes(p.situacao) && venceu({ dataPrevista, kmPrevisto: p.kmPrevisto }, hoje, p.veiculo.km),
    semWhatsapp: !p.cliente.whatsapp,
    cliente: p.cliente,
    veiculo: p.veiculo,
  };
}

export const rotuloVeiculo = (v: { marca: string; modelo: string; placa: string }) => `${v.marca} ${v.modelo} ${v.placa}`;

async function configCrm(db: Db) {
  return (await db.configuracaoCrm.findFirst()) ?? (await db.configuracaoCrm.create({ data: {} }));
}

async function travar(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM preventivas WHERE id = ${id} FOR UPDATE`;
  const atual = await tx.preventiva.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
  if (!atual) throw new NotFoundError('Preventiva não encontrada');
  return atual;
}

/** Enfileira o lembrete no WhatsApp atual (noop sem chave). Devolve se enfileirou. */
export async function enfileirarLembrete(
  p: PreventivaComRelacoes,
  config: { mensagemPreventiva: string },
  tenantSchema: string,
  createdBy?: string,
) {
  const { whatsappQueue } = await import('../../jobs/whatsapp.job.js');
  const dataPrevista = dia(p.dataPrevista);
  await whatsappQueue.add('enviar', {
    tenantSchema,
    para: p.cliente.whatsapp!,
    mensagem: montarMensagemPreventiva(config.mensagemPreventiva, {
      nome: p.cliente.nome,
      veiculo: rotuloVeiculo(p.veiculo),
      servico: p.descricao,
      dataPrevista,
      kmPrevisto: p.kmPrevisto,
    }),
    tipo: 'texto',
    clienteId: p.cliente.id,
    osId: p.ordemServicoId,
    interacaoTipo: 'PREVENTIVA',
    ...(createdBy ? { createdBy } : {}),
  });
}

/**
 * Na entrega da OS (mesma transação): marca como REALIZADA as preventivas anteriores do mesmo veículo
 * para o mesmo produto/serviço (D-W110-4/7) e cria uma preventiva por item aprovado com validade
 * (D-W110-3). Item reprovado, peça do cliente e item sem validade não geram. Idempotente (unique no item).
 */
export async function gerarPreventivasNaEntrega(
  tx: Prisma.TransactionClient,
  os: { id: string; clienteId: string; veiculoId: string },
  entregueEm: Date,
  kmSaida: number,
  userId: string,
) {
  const itens = await tx.osItem.findMany({
    where: { ordemServicoId: os.id, aprovado: true, OR: [{ produtoId: { not: null } }, { tipoServicoId: { not: null } }] },
    include: { produto: true, tipoServico: true },
    orderBy: { createdAt: 'asc' },
  });
  if (itens.length === 0) return;

  // Mesmo produto/serviço feito de novo → o anterior foi cumprido (também a peça fornecida pelo cliente).
  const produtoIds = [...new Set(itens.map((i) => i.produtoId).filter((x): x is string => !!x))];
  const servicoIds = [...new Set(itens.map((i) => i.tipoServicoId).filter((x): x is string => !!x))];
  const substituidas = {
    veiculoId: os.veiculoId,
    deletedAt: null,
    situacao: { in: [...VIVAS] },
    ordemServicoId: { not: os.id },
    OR: [{ produtoId: { in: produtoIds } }, { tipoServicoId: { in: servicoIds } }],
  } satisfies Prisma.PreventivaWhereInput;
  // G3: a AGENDADA que foi cumprida realiza também o agendamento ligado (senão ele vira "atrasado").
  const agendamentoIds = (
    await tx.preventiva.findMany({ where: { ...substituidas, agendamentoId: { not: null } }, select: { agendamentoId: true } })
  ).flatMap((x) => (x.agendamentoId ? [x.agendamentoId] : []));
  if (agendamentoIds.length > 0) {
    await tx.agendamento.updateMany({
      where: { id: { in: agendamentoIds }, situacao: 'ABERTO' },
      data: { situacao: 'REALIZADO', updatedBy: userId },
    });
  }
  await tx.preventiva.updateMany({ where: substituidas, data: { situacao: 'REALIZADA', updatedBy: userId } });

  const base = dataSP(entregueEm);
  const novas: Prisma.PreventivaCreateManyInput[] = [];
  // G1: no máximo uma preventiva por produto/tipo de serviço na OS (vale o primeiro item aprovado).
  const jaGerado = new Set<string>();
  for (const i of itens) {
    if (i.tipo === 'PECA' && i.fornecidoPeloCliente) continue;
    const chave = i.produtoId ? `p:${i.produtoId}` : `s:${i.tipoServicoId}`;
    const fonte = i.produto ?? i.tipoServico;
    const meses = fonte?.validadeMeses ?? null;
    const km = fonte?.validadeKm ?? null;
    if (meses === null && km === null) continue;
    if (jaGerado.has(chave)) continue;
    jaGerado.add(chave);
    novas.push({
      clienteId: os.clienteId,
      veiculoId: os.veiculoId,
      ordemServicoId: os.id,
      osItemId: i.id,
      produtoId: i.produtoId,
      tipoServicoId: i.tipoServicoId,
      descricao: i.descricao,
      dataPrevista: meses !== null ? new Date(`${addMeses(base, meses)}T00:00:00.000Z`) : null,
      kmPrevisto: km !== null ? kmSaida + km : null,
      createdBy: userId,
    });
  }
  if (novas.length > 0) await tx.preventiva.createMany({ data: novas, skipDuplicates: true });
}

export class PreventivaService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Listagem paginada. Todo filtro, o total e a paginação são decididos no SQL (sem listas de ids em memória).
   *
   * Regras:
   * - `atrasadas`: PENDENTE/LEMBRADA com data prevista passada ou km do veículo já alcançado (true = só elas, false = as demais).
   * - Período (`de`/`ate`) sem `porKm`: só as preventivas com data prevista dentro do período.
   * - `porKm` sem período: só as que têm km previsto e NÃO têm data prevista.
   * - `porKm` com período: (data prevista no período) OU (sem data e com km previsto).
   */
  async listar(q: ListarPreventivasQuery, agora = new Date()) {
    const hoje = dataSP(agora);
    const periodo = q.de || q.ate;
    const condicoes: Prisma.Sql[] = [Prisma.sql`p.deleted_at IS NULL`];
    if (q.situacao) condicoes.push(Prisma.sql`p.situacao = ${q.situacao}::"SituacaoPreventiva"`);

    const dataNoPeriodo: Prisma.Sql[] = [Prisma.sql`p.data_prevista IS NOT NULL`];
    if (q.de) dataNoPeriodo.push(Prisma.sql`p.data_prevista >= ${q.de}::date`);
    if (q.ate) dataNoPeriodo.push(Prisma.sql`p.data_prevista <= ${q.ate}::date`);
    const soKm = Prisma.sql`(p.data_prevista IS NULL AND p.km_previsto IS NOT NULL)`;
    if (periodo && q.porKm) condicoes.push(Prisma.sql`((${Prisma.join(dataNoPeriodo, ' AND ')}) OR ${soKm})`);
    else if (periodo) condicoes.push(Prisma.sql`(${Prisma.join(dataNoPeriodo, ' AND ')})`);
    else if (q.porKm) condicoes.push(soKm);

    const atrasada = Prisma.sql`(p.situacao IN ('PENDENTE', 'LEMBRADA')
      AND ((p.data_prevista IS NOT NULL AND p.data_prevista < ${hoje}::date)
        OR (p.km_previsto IS NOT NULL AND v.km >= p.km_previsto)))`;
    if (q.atrasadas === true) condicoes.push(atrasada);
    else if (q.atrasadas === false) condicoes.push(Prisma.sql`NOT ${atrasada}`);

    const onde = Prisma.join(condicoes, ' AND ');
    const [[contagem], idsPagina] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*)::bigint AS total FROM preventivas p JOIN veiculos v ON v.id = p.veiculo_id WHERE ${onde}`,
      this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT p.id FROM preventivas p JOIN veiculos v ON v.id = p.veiculo_id WHERE ${onde}
        ORDER BY p.data_prevista ASC NULLS LAST, p.km_previsto ASC NULLS LAST, p.created_at ASC, p.id ASC
        LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
    ]);
    const total = Number(contagem?.total ?? 0);
    const ordem = new Map(idsPagina.map((r, i) => [r.id, i]));
    const linhas = await this.prisma.preventiva.findMany({ where: { id: { in: idsPagina.map((r) => r.id) } }, include: INCLUDE });
    linhas.sort((a, b) => ordem.get(a.id)! - ordem.get(b.id)!);
    return { data: linhas.map((l) => dto(l, hoje)), meta: { total, page: q.page, pageSize: q.pageSize } };
  }

  async daOs(osId: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null }, select: { id: true } });
    if (!os) throw new NotFoundError('OS não encontrada');
    const hoje = dataSP(new Date());
    const linhas = await this.prisma.preventiva.findMany({
      where: { ordemServicoId: osId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: INCLUDE,
    });
    return { data: linhas.map((l) => dto(l, hoje)) };
  }

  /** "Enviar lembrete agora": mesma fila do job; sem WhatsApp não há como enviar. */
  async lembrar(id: string, quem: Quem, tenantSchema: string) {
    const { anterior, atual } = await this.prisma.$transaction(async (tx) => {
      const p = await travar(tx, id);
      if (!(ABERTAS as readonly string[]).includes(p.situacao)) {
        throw new BusinessRuleError('Só é possível lembrar preventivas pendentes ou já lembradas');
      }
      if (!p.cliente.whatsapp) throw new BusinessRuleError('Cliente sem WhatsApp cadastrado');
      const atualizada = await tx.preventiva.update({
        where: { id },
        data: { situacao: 'LEMBRADA', lembreteEnviadoEm: new Date(), updatedBy: quem.id },
        include: INCLUDE,
      });
      return { anterior: p, atual: atualizada };
    });
    try {
      await enfileirarLembrete(atual, await configCrm(this.prisma), tenantSchema, quem.id);
    } catch (e) {
      // G5: só desfaz se ninguém mexeu na preventiva enquanto a fila falhava.
      await this.prisma.preventiva.updateMany({
        where: { id, situacao: 'LEMBRADA' },
        data: { situacao: anterior.situacao, lembreteEnviadoEm: anterior.lembreteEnviadoEm },
      });
      throw e;
    }
    return { data: dto(atual, dataSP(new Date())), message: 'Lembrete enviado' };
  }

  /** Cria o agendamento (W1-9) ligado à preventiva e passa para AGENDADA. */
  async agendar(id: string, body: AgendarPreventiva, quem: Quem) {
    const atual = await this.prisma.$transaction(async (tx) => {
      const p = await travar(tx, id);
      if (!(ABERTAS as readonly string[]).includes(p.situacao)) {
        throw new BusinessRuleError('Só é possível agendar preventivas pendentes ou lembradas');
      }
      const ag = await tx.agendamento.create({
        data: {
          inicio: new Date(body.inicio),
          duracaoMin: body.duracaoMin,
          clienteId: p.clienteId,
          veiculoId: p.veiculoId,
          descricao: p.descricao,
          createdBy: quem.id,
        },
      });
      return tx.preventiva.update({
        where: { id },
        data: { situacao: 'AGENDADA', agendamentoId: ag.id, updatedBy: quem.id },
        include: INCLUDE,
      });
    });
    return { data: dto(atual, dataSP(new Date())), message: 'Preventiva agendada' };
  }

  async cancelar(id: string, quem: Quem) {
    const atual = await this.prisma.$transaction(async (tx) => {
      const p = await travar(tx, id);
      if (!(VIVAS as readonly string[]).includes(p.situacao)) {
        throw new BusinessRuleError('Esta preventiva não pode mais ser cancelada');
      }
      if (p.agendamentoId) {
        await tx.agendamento.updateMany({
          where: { id: p.agendamentoId, situacao: 'ABERTO' },
          data: { situacao: 'CANCELADO', updatedBy: quem.id },
        });
      }
      return tx.preventiva.update({ where: { id }, data: { situacao: 'CANCELADA', updatedBy: quem.id }, include: INCLUDE });
    });
    return { data: dto(atual, dataSP(new Date())), message: 'Preventiva cancelada' };
  }

  /** Passo 3 do job de CRM: lembra, uma única vez, as PENDENTES que chegaram na hora. */
  async lembrarVencidas(tenantSchema: string, agora: Date) {
    const config = await configCrm(this.prisma);
    if (!config.lembreteRevisao) return 0;
    const hoje = dataSP(agora);
    const candidatas = await this.prisma.preventiva.findMany({
      where: { deletedAt: null, situacao: 'PENDENTE', cliente: { deletedAt: null, ativo: true } },
      include: INCLUDE,
    });
    let enviadas = 0;
    for (const p of candidatas) {
      if (!p.cliente.whatsapp) continue; // continua PENDENTE; a lista mostra "sem WhatsApp"
      const alvo = { dataPrevista: dia(p.dataPrevista), kmPrevisto: p.kmPrevisto };
      if (!deveLembrar(alvo, hoje, p.veiculo.km, config.diasAntecedenciaPreventiva, config.kmAntecedencia)) continue;
      // Reivindica a linha antes de enfileirar: duas rodadas simultâneas não enviam duas vezes.
      const { count } = await this.prisma.preventiva.updateMany({
        where: { id: p.id, situacao: 'PENDENTE' },
        data: { situacao: 'LEMBRADA', lembreteEnviadoEm: agora },
      });
      if (count === 0) continue;
      try {
        await enfileirarLembrete(p, config, tenantSchema);
        enviadas++;
      } catch {
        await this.prisma.preventiva.updateMany({
          where: { id: p.id, situacao: 'LEMBRADA' },
          data: { situacao: 'PENDENTE', lembreteEnviadoEm: null },
        });
      }
    }
    return enviadas;
  }
}
