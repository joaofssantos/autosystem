import { Prisma, type PrismaClient } from '@prisma/client';
import { buildMeta } from '@oficina/shared';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import type {
  AtualizarServicoBody,
  AtualizarTemparioBody,
  CriarServicoBody,
  CriarTemparioBody,
  ListarServicosQuery,
  ListarTemparioQuery,
  ResolverTemparioQueryInput,
} from './servicos.schema.js';

function toDecimal(value: number) {
  return new Prisma.Decimal(value);
}

export type TemparioFonte = 'exato' | 'modelo' | 'generico';
export type ResolverTemparioResult = { tempoHoras: number | null; fonte: TemparioFonte | null };

export class ServicosService {
  constructor(private prisma: PrismaClient) {}

  async listar(params: ListarServicosQuery) {
    const where = {
      deletedAt: null,
      ...(typeof params.ativo === 'boolean' ? { ativo: params.ativo } : {}),
      ...(params.categoria ? { categoria: params.categoria } : {}),
    } satisfies Prisma.TipoServicoWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.tipoServico.count({ where }),
      this.prisma.tipoServico.findMany({
        where,
        orderBy: [{ categoria: 'asc' }, { nome: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const servico = await this.prisma.tipoServico.findFirst({
      where: { id, deletedAt: null },
      include: { tempario: { orderBy: [{ marca: 'asc' }, { modelo: 'asc' }, { anoInicio: 'asc' }] } },
    });
    if (!servico) throw new NotFoundError('Serviço não encontrado');
    return { data: servico };
  }

  async criar(data: CriarServicoBody, userId: string) {
    const existing = await this.prisma.tipoServico.findFirst({
      where: { nome: data.nome, deletedAt: null },
    });
    if (existing) throw new ConflictError('Já existe um serviço com este nome');

    const created = await this.prisma.tipoServico.create({
      data: {
        nome: data.nome,
        categoria: data.categoria,
        descricao: data.descricao ?? null,
        validadeMeses: data.validadeMeses ?? null,
        validadeKm: data.validadeKm ?? null,
        ativo: true,
        // schema atual não possui createdBy/updatedBy para TipoServico
      },
    });

    return { data: created, message: 'Serviço criado com sucesso' };
  }

  async atualizar(id: string, data: AtualizarServicoBody, userId: string) {
    const servico = await this.prisma.tipoServico.findFirst({ where: { id, deletedAt: null } });
    if (!servico) throw new NotFoundError('Serviço não encontrado');

    if (data.nome && data.nome !== servico.nome) {
      const existing = await this.prisma.tipoServico.findFirst({ where: { nome: data.nome, deletedAt: null } });
      if (existing) throw new ConflictError('Já existe um serviço com este nome');
    }

    const updated = await this.prisma.tipoServico.update({
      where: { id },
      data: {
        ...(typeof data.nome === 'string' ? { nome: data.nome } : {}),
        ...(data.categoria ? { categoria: data.categoria } : {}),
        ...(data.descricao !== undefined ? { descricao: data.descricao ?? null } : {}),
        ...(data.validadeMeses !== undefined ? { validadeMeses: data.validadeMeses } : {}),
        ...(data.validadeKm !== undefined ? { validadeKm: data.validadeKm } : {}),
      },
    });

    return { data: updated, message: 'Serviço atualizado com sucesso' };
  }

  async inativar(id: string) {
    const servico = await this.prisma.tipoServico.findFirst({ where: { id, deletedAt: null } });
    if (!servico) throw new NotFoundError('Serviço não encontrado');

    const updated = await this.prisma.tipoServico.update({
      where: { id },
      data: { ativo: false, deletedAt: new Date() },
    });
    return { data: updated, message: 'Serviço inativado' };
  }

  async listarTempario(params: ListarTemparioQuery) {
    const where = {
      ...(params.tipoServicoId ? { tipoServicoId: params.tipoServicoId } : {}),
      ...(params.marca ? { marca: { contains: params.marca, mode: 'insensitive' as const } } : {}),
      ...(params.modelo ? { modelo: { contains: params.modelo, mode: 'insensitive' as const } } : {}),
    } satisfies Prisma.TemparioWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.tempario.count({ where }),
      this.prisma.tempario.findMany({
        where,
        orderBy: [{ tipoServicoId: 'asc' }, { marca: 'asc' }, { modelo: 'asc' }, { anoInicio: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { tipoServico: { select: { id: true, nome: true, categoria: true } } },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async criarTempario(data: CriarTemparioBody) {
    const servico = await this.prisma.tipoServico.findFirst({ where: { id: data.tipoServicoId, deletedAt: null } });
    if (!servico) throw new NotFoundError('Serviço não encontrado');

    const created = await this.prisma.tempario.create({
      data: {
        tipoServicoId: data.tipoServicoId,
        marca: data.marca ?? null,
        modelo: data.modelo ?? null,
        anoInicio: data.anoInicio ?? null,
        anoFim: data.anoFim ?? null,
        tempoHoras: toDecimal(data.tempoHoras),
      },
    });
    return { data: created, message: 'Tempário criado com sucesso' };
  }

  async atualizarTempario(id: string, data: AtualizarTemparioBody) {
    const t = await this.prisma.tempario.findFirst({ where: { id } });
    if (!t) throw new NotFoundError('Tempário não encontrado');

    const updated = await this.prisma.tempario.update({
      where: { id },
      data: {
        ...(data.marca !== undefined ? { marca: data.marca ?? null } : {}),
        ...(data.modelo !== undefined ? { modelo: data.modelo ?? null } : {}),
        ...(data.anoInicio !== undefined ? { anoInicio: data.anoInicio ?? null } : {}),
        ...(data.anoFim !== undefined ? { anoFim: data.anoFim ?? null } : {}),
        ...(typeof data.tempoHoras === 'number' ? { tempoHoras: toDecimal(data.tempoHoras) } : {}),
      },
    });
    return { data: updated, message: 'Tempário atualizado com sucesso' };
  }

  async deletarTempario(id: string) {
    const t = await this.prisma.tempario.findFirst({ where: { id } });
    if (!t) throw new NotFoundError('Tempário não encontrado');
    await this.prisma.tempario.delete({ where: { id } });
    return { data: { id }, message: 'Tempário removido' };
  }

  async resolverTempario(params: ResolverTemparioQueryInput): Promise<ResolverTemparioResult> {
    const { tipoServicoId, marca, modelo, ano } = params;

    // 1) Exato (marca + modelo + ano dentro do range)
    if (marca && modelo && ano) {
      const exato = await this.prisma.tempario.findFirst({
        where: {
          tipoServicoId,
          marca,
          modelo,
          anoInicio: { lte: ano },
          anoFim: { gte: ano },
        },
      });
      if (exato) return { tempoHoras: exato.tempoHoras.toNumber(), fonte: 'exato' };
    }

    // 2) Marca + modelo (sem ano)
    if (marca && modelo) {
      const porModelo = await this.prisma.tempario.findFirst({
        where: { tipoServicoId, marca, modelo, anoInicio: null, anoFim: null },
      });
      if (porModelo) return { tempoHoras: porModelo.tempoHoras.toNumber(), fonte: 'modelo' };
    }

    // 3) Genérico
    const generico = await this.prisma.tempario.findFirst({
      where: { tipoServicoId, marca: null, modelo: null },
    });
    if (generico) return { tempoHoras: generico.tempoHoras.toNumber(), fonte: 'generico' };

    return { tempoHoras: null, fonte: null };
  }
}

