import { Prisma, type PrismaClient } from '@prisma/client';

import { buildMeta } from '@oficina/shared';

import { BusinessRuleError, ConflictError, NotFoundError } from '../../lib/errors.js';

/**
 * W2-9 / D-W29-4 — restaurar cadastros com exclusão lógica (`deletedAt`). Só o dono (`registro:restaurar`).
 *
 * Recursos com exclusão lógica cobertos: clientes, veículos, produtos, tipos de serviço e funcionários.
 * Fora (sem `deletedAt` útil para o usuário ou com ciclo próprio): fornecedores, pedidos de compra, OS,
 * vendas de balcão, agendamentos, preventivas, contas/títulos financeiros, usuários, checklists e categorias.
 */
export type RecursoRestauravel = 'clientes' | 'veiculos' | 'produtos' | 'servicos' | 'funcionarios';

type Registro = { id: string; deletedAt: Date | null; [k: string]: unknown };

type Modelo = {
  count(args: unknown): Promise<number>;
  findMany(args: unknown): Promise<Registro[]>;
  findFirst(args: unknown): Promise<Registro | null>;
  update(args: unknown): Promise<Registro>;
};

type Config = {
  rotulo: string;
  modelo: (p: PrismaClient) => Modelo;
  /** Campos únicos (ou tratados como únicos) que não podem colidir com um registro ativo. */
  unicos: Array<{ campo: string; rotulo: string }>;
  /** O que a exclusão desfez além do `deletedAt` (a restauração refaz). */
  aoRestaurar?: Record<string, unknown>;
  /** Grava `updatedBy` (nem todo modelo tem o campo). */
  updatedBy: boolean;
  include?: Record<string, unknown>;
};

const CONFIG: Record<RecursoRestauravel, Config> = {
  clientes: {
    rotulo: 'cliente',
    modelo: (p) => p.cliente as unknown as Modelo,
    unicos: [{ campo: 'documento', rotulo: 'CPF/CNPJ' }],
    updatedBy: true,
  },
  veiculos: {
    rotulo: 'veículo',
    modelo: (p) => p.veiculo as unknown as Modelo,
    unicos: [{ campo: 'placa', rotulo: 'placa' }],
    updatedBy: true,
    include: { cliente: { select: { id: true, nome: true } } },
  },
  produtos: {
    rotulo: 'produto',
    modelo: (p) => p.produto as unknown as Modelo,
    unicos: [{ campo: 'codigo', rotulo: 'código' }],
    aoRestaurar: { ativo: true },
    updatedBy: true,
  },
  servicos: {
    rotulo: 'tipo de serviço',
    modelo: (p) => p.tipoServico as unknown as Modelo,
    unicos: [{ campo: 'nome', rotulo: 'nome' }],
    aoRestaurar: { ativo: true },
    updatedBy: false,
  },
  funcionarios: {
    rotulo: 'funcionário',
    modelo: (p) => p.funcionario as unknown as Modelo,
    unicos: [{ campo: 'documento', rotulo: 'CPF/CNPJ' }],
    updatedBy: true,
  },
};

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export class RestaurarService {
  constructor(private prisma: PrismaClient) {}

  async listarExcluidos(recurso: RecursoRestauravel, params: { page: number; pageSize: number }) {
    const c = CONFIG[recurso];
    const where = { deletedAt: { not: null } };
    const modelo = c.modelo(this.prisma);
    const [total, data] = await Promise.all([
      modelo.count({ where }),
      modelo.findMany({
        where,
        orderBy: { deletedAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        ...(c.include ? { include: c.include } : {}),
      }),
    ]);
    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  /** CPF/CNPJ conflita pelos dígitos (formatado × só dígitos). O cliente Prisma já resolve o schema do tenant. */
  private async conflitoDocumento(recurso: RecursoRestauravel, valor: string, id: string): Promise<boolean> {
    const digitos = valor.replace(/\D/g, '');
    if (!digitos) return false;
    const tabela = recurso === 'clientes' ? Prisma.raw('clientes') : Prisma.raw('funcionarios');
    const r = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM ${tabela}
       WHERE deleted_at IS NULL AND id <> ${id}
         AND regexp_replace(documento, ${'\\D'}, '', 'g') = ${digitos}
       LIMIT 1`);
    return r.length > 0;
  }

  async restaurar(recurso: RecursoRestauravel, id: string, userId: string) {
    const c = CONFIG[recurso];
    const modelo = c.modelo(this.prisma);
    const registro = await modelo.findFirst({ where: { id, deletedAt: { not: null } } });
    if (!registro) throw new NotFoundError(`${capitalizar(c.rotulo)} excluído não encontrado`);

    if (recurso === 'veiculos') {
      const dono = await this.prisma.cliente.findFirst({ where: { id: registro.clienteId as string, deletedAt: null }, select: { id: true } });
      if (!dono) throw new BusinessRuleError('Restaure o cliente deste veículo antes de restaurar o veículo.');
    }

    for (const { campo, rotulo } of c.unicos) {
      const valor = registro[campo];
      if (valor === null || valor === undefined || valor === '') continue;
      const conflito =
        campo === 'documento'
          ? await this.conflitoDocumento(recurso, String(valor), id)
          : await modelo.findFirst({ where: { [campo]: valor, deletedAt: null, id: { not: id } }, select: { id: true } });
      if (conflito) throw new ConflictError(`Já existe um ${c.rotulo} ativo com ${rotulo} ${String(valor)}; nada foi restaurado.`);
    }

    const restaurado = await modelo.update({
      where: { id },
      data: { deletedAt: null, ...c.aoRestaurar, ...(c.updatedBy ? { updatedBy: userId } : {}) },
      ...(c.include ? { include: c.include } : {}),
    });
    return { data: restaurado, message: `${capitalizar(c.rotulo)} restaurado com sucesso` };
  }
}
