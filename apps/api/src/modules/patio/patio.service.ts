import type { PrismaClient, Prisma } from '@prisma/client';
import { buildMeta } from '@oficina/shared';
import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import type {
  AtualizarVagaBody,
  CriarAlocacaoBody,
  CriarVagaBody,
  ListarAlocacoesQuery,
  ListarVagasQuery,
} from './patio.schema.js';

type PatioStatusRow = {
  id: string;
  codigo: string;
  nome: string;
  tipo: string;
  status: 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
  alocacao_id: string | null;
  ordem_servico_id: string | null;
  inicio: Date | null;
  tempo_minutos: number | null;
  numero_os: string | null;
  prioridade: boolean | null;
  placa: string | null;
  modelo: string | null;
  marca: string | null;
  cliente_nome: string | null;
  funcionario_nome: string | null;
};

export class PatioService {
  constructor(private prisma: PrismaClient | Prisma.TransactionClient) {}

  async statusPatio() {
    const rows = await this.prisma.$queryRaw<PatioStatusRow[]>`
      SELECT
        v.id,
        v.codigo,
        v.nome,
        v.tipo,
        CASE
          WHEN v.status = 'MANUTENCAO' THEN 'MANUTENCAO'
          WHEN a.id IS NOT NULL THEN 'OCUPADA'
          ELSE 'LIVRE'
        END AS status,
        a.id as alocacao_id,
        a.ordem_servico_id,
        a.inicio,
        EXTRACT(EPOCH FROM (NOW() - a.inicio))/60 as tempo_minutos,
        os.numero as numero_os,
        os.prioridade as prioridade,
        ve.placa,
        ve.modelo,
        ve.marca,
        cl.nome as cliente_nome,
        f.nome as funcionario_nome
      FROM vagas v
      LEFT JOIN alocacoes a ON a.vaga_id = v.id AND a.ativa = true
      LEFT JOIN ordens_servico os ON os.id = a.ordem_servico_id AND os.deleted_at IS NULL
      LEFT JOIN veiculos ve ON ve.id = os.veiculo_id AND ve.deleted_at IS NULL
      LEFT JOIN clientes cl ON cl.id = os.cliente_id AND cl.deleted_at IS NULL
      LEFT JOIN funcionarios f ON f.id = a.funcionario_id AND f.deleted_at IS NULL
      WHERE v.ativo = true AND v.deleted_at IS NULL
      ORDER BY v.codigo;
    `;

    const data = rows.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nome: r.nome,
      tipo: r.tipo,
      status: r.status,
      alocacaoAtiva:
        r.alocacao_id && r.ordem_servico_id && r.inicio && r.numero_os && r.placa && r.modelo && r.marca && r.cliente_nome
          ? {
              id: r.alocacao_id,
              ordemServicoId: r.ordem_servico_id,
              numeroOs: r.numero_os,
              prioridade: r.prioridade === true,
              veiculo: { placa: r.placa, modelo: r.modelo, marca: r.marca },
              cliente: { nome: r.cliente_nome },
              funcionario: r.funcionario_nome ? { nome: r.funcionario_nome } : null,
              inicio: r.inicio.toISOString(),
              tempoMinutos: Number(r.tempo_minutos ?? 0),
            }
          : null,
    }));

    return { data };
  }

  async listarVagas(params: ListarVagasQuery) {
    const where = {
      deletedAt: null,
      ativo: true,
      ...(params.tipo ? { tipo: params.tipo } : {}),
    } satisfies Prisma.VagaWhereInput;

    const [total, vagas] = await Promise.all([
      this.prisma.vaga.count({ where }),
      this.prisma.vaga.findMany({
        where,
        orderBy: { codigo: 'asc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    // status é derivado: se houver alocação ativa => OCUPADA; senão MANUTENCAO quando setado manualmente; senão LIVRE.
    const vagaIds = vagas.map((v) => v.id);
    const active = await this.prisma.alocacao.findMany({
      where: { vagaId: { in: vagaIds }, ativa: true },
      select: { vagaId: true },
    });
    const occupied = new Set(active.map((a) => a.vagaId));

    const data = vagas
      .map((v) => ({
        ...v,
        statusAtual: v.status === 'MANUTENCAO' ? 'MANUTENCAO' : occupied.has(v.id) ? 'OCUPADA' : 'LIVRE',
      }))
      .filter((v) => (params.status ? v.statusAtual === params.status : true));

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async criarVaga(data: CriarVagaBody, userId: string) {
    const created = await this.prisma.vaga.create({
      data: {
        codigo: data.codigo,
        nome: data.nome,
        tipo: data.tipo,
        capacidade: data.capacidade,
        observacoes: data.observacoes,
        createdBy: userId,
        status: 'LIVRE',
        ativo: true,
      },
    });
    return { data: created, message: 'Vaga criada com sucesso' };
  }

  async atualizarVaga(id: string, data: AtualizarVagaBody, userId: string) {
    const existing = await this.prisma.vaga.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Vaga não encontrada');

    const updated = await this.prisma.vaga.update({
      where: { id },
      data: {
        ...data,
        updatedBy: userId,
      },
    });
    return { data: updated, message: 'Vaga atualizada com sucesso' };
  }

  async deletarVaga(id: string, userId: string) {
    const existing = await this.prisma.vaga.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Vaga não encontrada');

    const ativa = await this.prisma.alocacao.count({ where: { vagaId: id, ativa: true } });
    if (ativa > 0) {
      throw new BusinessRuleError('Não é possível excluir a vaga: existe alocação ativa.');
    }

    await this.prisma.vaga.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });

    return { data: { id }, message: 'Vaga removida com sucesso' };
  }

  async toggleManutencao(id: string, userId: string) {
    const vaga = await this.prisma.vaga.findFirst({ where: { id, deletedAt: null } });
    if (!vaga) throw new NotFoundError('Vaga não encontrada');

    const ativa = await this.prisma.alocacao.count({ where: { vagaId: id, ativa: true } });
    if (ativa > 0 && vaga.status !== 'MANUTENCAO') {
      throw new BusinessRuleError('Não é possível colocar a vaga em manutenção: existe alocação ativa.');
    }

    const nextStatus = vaga.status === 'MANUTENCAO' ? 'LIVRE' : 'MANUTENCAO';
    const updated = await this.prisma.vaga.update({
      where: { id },
      data: { status: nextStatus, updatedBy: userId },
    });
    return { data: updated, message: 'Status de manutenção atualizado' };
  }

  async listarAlocacoes(params: ListarAlocacoesQuery) {
    const where = {
      ...(params.vagaId ? { vagaId: params.vagaId } : {}),
      ...(params.funcionarioId ? { funcionarioId: params.funcionarioId } : {}),
      ...(params.ordemServicoId ? { ordemServicoId: params.ordemServicoId } : {}),
    } satisfies Prisma.AlocacaoWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.alocacao.count({ where }),
      this.prisma.alocacao.findMany({
        where,
        orderBy: { inicio: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          vaga: { select: { id: true, codigo: true, nome: true, tipo: true } },
          funcionario: { select: { id: true, nome: true } },
          ordemServico: {
            select: {
              id: true,
              numero: true,
              status: true,
              createdAt: true,
              veiculo: { select: { id: true, placa: true, marca: true, modelo: true } },
              cliente: { select: { id: true, nome: true } },
            },
          },
        },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async criarAlocacao(data: CriarAlocacaoBody) {
    const vaga = await this.prisma.vaga.findFirst({
      where: { id: data.vagaId, deletedAt: null, ativo: true },
      select: { id: true, status: true },
    });
    if (!vaga) throw new NotFoundError('Vaga não encontrada');
    if (vaga.status === 'MANUTENCAO') {
      throw new BusinessRuleError('Não é possível alocar: vaga em manutenção.');
    }

    const os = await this.prisma.ordemServico.findFirst({
      where: { id: data.ordemServicoId, deletedAt: null },
      select: { id: true },
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    const vagaOcupada = await this.prisma.alocacao.count({ where: { vagaId: data.vagaId, ativa: true } });
    if (vagaOcupada > 0) {
      throw new BusinessRuleError('Não é possível alocar: vaga já ocupada.');
    }

    if (data.funcionarioId) {
      const funcionarioOcupado = await this.prisma.alocacao.count({
        where: { funcionarioId: data.funcionarioId, ativa: true },
      });
      if (funcionarioOcupado > 0) {
        throw new BusinessRuleError('Não é possível alocar: funcionário já está em outra vaga ativa.');
      }
    }

    const created = await this.prisma.alocacao.create({
      data: {
        vagaId: data.vagaId,
        ordemServicoId: data.ordemServicoId,
        funcionarioId: data.funcionarioId,
        ativa: true,
        inicio: new Date(),
      },
    });

    return { data: created, message: 'Alocação criada com sucesso' };
  }

  async encerrarAlocacao(id: string) {
    const existing = await this.prisma.alocacao.findFirst({ where: { id } });
    if (!existing) throw new NotFoundError('Alocação não encontrada');
    if (!existing.ativa) {
      return { data: existing, message: 'Alocação já estava encerrada' };
    }

    const updated = await this.prisma.alocacao.update({
      where: { id },
      data: { ativa: false, fim: new Date() },
    });

    return { data: updated, message: 'Alocação encerrada com sucesso' };
  }

  async encerrarAlocacoesAtivasPorOs(ordemServicoId: string) {
    await this.prisma.alocacao.updateMany({
      where: { ordemServicoId, ativa: true },
      data: { ativa: false, fim: new Date() },
    });
    return { data: { ordemServicoId }, message: 'Alocações ativas encerradas' };
  }
}
