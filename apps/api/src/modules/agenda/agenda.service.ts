import { Prisma, type PrismaClient, type SituacaoAgendamento } from '@prisma/client';
import {
  instanteSP,
  type AbrirOsAgendamento,
  type AtualizarAgendamento,
  type CriarAgendamento,
  type ListarAgendaQuery,
} from '@oficina/shared';

import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors.js';
import { addDias } from '../financeiro/financeiro.money.js';
import { OsService } from '../os/os.service.js';

type Quem = { id: string; role: string };
type Db = Prisma.TransactionClient | PrismaClient;

const INCLUDE = {
  cliente: { select: { id: true, nome: true, telefone: true, whatsapp: true } },
  veiculo: { select: { id: true, placa: true, marca: true, modelo: true, km: true } },
  ordemServico: { select: { id: true, numero: true } },
} as const;

const TRANSICOES: Record<SituacaoAgendamento, SituacaoAgendamento[]> = {
  ABERTO: ['REALIZADO', 'CANCELADO'],
  CANCELADO: ['ABERTO'],
  // REALIZADO é final; só dono/gerente reabrem (ver `assegurarRealizado`).
  REALIZADO: ['ABERTO'],
};

/** Atrasado é derivado (nunca gravado): ABERTO com início antes de agora. */
function dto<T extends { situacao: SituacaoAgendamento; inicio: Date }>(a: T, agora = new Date()) {
  return { ...a, atrasado: a.situacao === 'ABERTO' && a.inicio < agora };
}

function assegurarRealizado(situacao: SituacaoAgendamento, quem: Quem) {
  if (situacao === 'REALIZADO' && quem.role !== 'owner' && quem.role !== 'manager') {
    throw new ForbiddenError('Só o dono ou o gerente podem alterar um agendamento realizado');
  }
}

async function assegurarClienteVeiculo(db: Db, clienteId: string, veiculoId: string | null) {
  const cliente = await db.cliente.findFirst({ where: { id: clienteId, deletedAt: null }, select: { id: true } });
  if (!cliente) throw new ValidationError('Cliente não encontrado');
  if (!veiculoId) return;
  const veiculo = await db.veiculo.findFirst({ where: { id: veiculoId, clienteId, deletedAt: null }, select: { id: true } });
  if (!veiculo) throw new ValidationError('Veículo não encontrado para este cliente');
}

/** Trava a linha até o fim da transação: duas gravações no mesmo agendamento não se cruzam. */
async function travar(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM agendamentos WHERE id = ${id} FOR UPDATE`;
  const atual = await tx.agendamento.findFirst({ where: { id, deletedAt: null } });
  if (!atual) throw new NotFoundError('Agendamento não encontrado');
  return atual;
}

export class AgendaService {
  constructor(private prisma: PrismaClient) {}

  async listar({ de, ate }: ListarAgendaQuery) {
    const data = await this.prisma.agendamento.findMany({
      where: { deletedAt: null, inicio: { gte: instanteSP(de), lt: instanteSP(addDias(ate, 1)) } },
      orderBy: [{ inicio: 'asc' }, { createdAt: 'asc' }],
      include: INCLUDE,
    });
    return { data: data.map((a) => dto(a)) };
  }

  async atrasados() {
    const agora = new Date();
    const where = { deletedAt: null, situacao: 'ABERTO' as const, inicio: { lt: agora } };
    const [data, total] = await Promise.all([
      this.prisma.agendamento.findMany({ where, orderBy: { inicio: 'asc' }, take: 100, include: INCLUDE }),
      this.prisma.agendamento.count({ where }),
    ]);
    // A lista é cortada em 100; o total diz quantos existem.
    return { data: data.map((a) => dto(a, agora)), meta: { total } };
  }

  async buscar(id: string) {
    const a = await this.prisma.agendamento.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
    if (!a) throw new NotFoundError('Agendamento não encontrado');
    return { data: dto(a) };
  }

  async criar(body: CriarAgendamento, quem: Quem) {
    await assegurarClienteVeiculo(this.prisma, body.clienteId, body.veiculoId ?? null);
    const a = await this.prisma.agendamento.create({
      data: {
        inicio: new Date(body.inicio),
        duracaoMin: body.duracaoMin,
        clienteId: body.clienteId,
        veiculoId: body.veiculoId ?? null,
        descricao: body.descricao || null,
        createdBy: quem.id,
      },
      include: INCLUDE,
    });
    return { data: dto(a), message: 'Agendamento criado' };
  }

  async atualizar(id: string, body: AtualizarAgendamento, quem: Quem) {
    const a = await this.prisma.$transaction(async (tx) => {
      const atual = await travar(tx, id);
      if (atual.situacao !== 'ABERTO') {
        throw new BusinessRuleError('Só é possível editar um agendamento em aberto');
      }
      if (body.clienteId !== undefined || body.veiculoId !== undefined) {
        await assegurarClienteVeiculo(
          tx,
          body.clienteId ?? atual.clienteId,
          body.veiculoId !== undefined ? body.veiculoId : atual.veiculoId,
        );
      }
      return tx.agendamento.update({
        where: { id },
        data: {
          ...(body.inicio ? { inicio: new Date(body.inicio) } : {}),
          ...(body.duracaoMin !== undefined ? { duracaoMin: body.duracaoMin } : {}),
          ...(body.clienteId ? { clienteId: body.clienteId } : {}),
          ...(body.veiculoId !== undefined ? { veiculoId: body.veiculoId } : {}),
          ...(body.descricao !== undefined ? { descricao: body.descricao || null } : {}),
          updatedBy: quem.id,
        },
        include: INCLUDE,
      });
    });
    return { data: dto(a), message: 'Agendamento atualizado' };
  }

  async mudarSituacao(id: string, nova: SituacaoAgendamento, quem: Quem) {
    const a = await this.prisma.$transaction(async (tx) => {
      const atual = await travar(tx, id);
      if (!TRANSICOES[atual.situacao].includes(nova)) {
        throw new BusinessRuleError(`Transição inválida: ${atual.situacao} → ${nova}`);
      }
      assegurarRealizado(atual.situacao, quem);
      return tx.agendamento.update({ where: { id }, data: { situacao: nova, updatedBy: quem.id }, include: INCLUDE });
    });
    return { data: dto(a), message: 'Situação atualizada' };
  }

  async remover(id: string, quem: Quem) {
    await this.prisma.$transaction(async (tx) => {
      const atual = await travar(tx, id);
      assegurarRealizado(atual.situacao, quem);
      await tx.agendamento.update({ where: { id }, data: { deletedAt: new Date(), updatedBy: quem.id } });
    });
    return { data: { id }, message: 'Agendamento removido' };
  }

  /** Cria a OS pelo fluxo normal, liga ao agendamento e marca REALIZADO — tudo ou nada. */
  async abrirOs(id: string, body: AbrirOsAgendamento, quem: Quem) {
    const os = await this.prisma.$transaction(async (tx) => {
      const atual = await travar(tx, id);
      if (atual.ordemServicoId) throw new ConflictError('Este agendamento já tem uma OS aberta');
      if (atual.situacao !== 'ABERTO') {
        throw new BusinessRuleError('Só é possível abrir OS de um agendamento em aberto');
      }
      const veiculoId = body.veiculoId ?? atual.veiculoId;
      if (!veiculoId) throw new BusinessRuleError('Escolha o veículo antes de abrir a OS');
      await assegurarClienteVeiculo(tx, atual.clienteId, veiculoId);

      const criada = await new OsService(this.prisma).criarNaTransacao(
        tx,
        {
          clienteId: atual.clienteId,
          veiculoId,
          kmEntrada: body.kmEntrada,
          descricaoCliente: atual.descricao ?? undefined,
        },
        quem.id,
      );
      await tx.agendamento.update({
        where: { id },
        data: { ordemServicoId: criada.id, veiculoId, situacao: 'REALIZADO', updatedBy: quem.id },
      });
      return criada;
    });
    return { data: os, message: 'OS criada com sucesso' };
  }
}
