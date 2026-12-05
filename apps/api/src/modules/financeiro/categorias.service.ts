import type { CategoriaFinanceira, PrismaClient } from '@prisma/client';
import type {
  AtualizarCategoriaFinanceiraSchema,
  CategoriaFinanceiraDTO,
  CategoriaFinanceiraSchema,
} from '@oficina/shared';
import type { z } from 'zod';

import { BusinessRuleError, ConflictError, NotFoundError } from '../../lib/errors.js';

type CriarBody = z.infer<typeof CategoriaFinanceiraSchema>;
type AtualizarBody = z.infer<typeof AtualizarCategoriaFinanceiraSchema>;

function dto(c: CategoriaFinanceira): CategoriaFinanceiraDTO {
  return {
    id: c.id,
    titulo: c.titulo,
    cor: c.cor,
    grupoPaiId: c.grupoPaiId,
    tipo: c.tipo,
    natureza: c.natureza,
    tipoGasto: c.tipoGasto,
    ativa: c.ativa,
  };
}

export class CategoriasService {
  constructor(private prisma: PrismaClient) {}

  async listar() {
    const data = await this.prisma.categoriaFinanceira.findMany({
      where: { deletedAt: null },
      orderBy: { titulo: 'asc' },
    });
    return { data: data.map(dto) };
  }

  private async buscar(id: string) {
    const c = await this.prisma.categoriaFinanceira.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw new NotFoundError('Categoria não encontrada');
    return c;
  }

  private async tituloLivre(titulo: string, ignorarId?: string) {
    const existente = await this.prisma.categoriaFinanceira.findFirst({
      where: {
        deletedAt: null,
        titulo: { equals: titulo, mode: 'insensitive' },
        ...(ignorarId ? { id: { not: ignorarId } } : {}),
      },
    });
    if (existente) throw new ConflictError(`Já existe uma categoria com o título "${titulo}"`);
  }

  /** Um nível de grupo: o pai não tem pai e quem tem filhas não vira filha (sem ciclos). */
  private async validarGrupo(grupoPaiId: string, tipo: CategoriaFinanceira['tipo'], id?: string) {
    if (grupoPaiId === id) throw new BusinessRuleError('A categoria não pode ser o próprio grupo');
    const pai = await this.prisma.categoriaFinanceira.findFirst({ where: { id: grupoPaiId, deletedAt: null } });
    if (!pai) throw new BusinessRuleError('Grupo inexistente');
    if (pai.tipo !== tipo) throw new BusinessRuleError('O grupo precisa ser do mesmo tipo (receita ou despesa)');
    if (pai.grupoPaiId) throw new BusinessRuleError('Só há um nível de grupo: escolha uma categoria sem grupo');
    if (id && (await this.temFilhas(id))) {
      throw new BusinessRuleError('Esta categoria já é um grupo de outras e não pode entrar em outro grupo');
    }
  }

  private async temFilhas(id: string) {
    return (await this.prisma.categoriaFinanceira.count({ where: { grupoPaiId: id, deletedAt: null } })) > 0;
  }

  async criar(body: CriarBody, userId: string) {
    await this.tituloLivre(body.titulo);
    if (body.grupoPaiId) await this.validarGrupo(body.grupoPaiId, body.tipo);
    const despesa = body.tipo === 'DESPESA';
    const c = await this.prisma.categoriaFinanceira.create({
      data: {
        titulo: body.titulo,
        cor: body.cor,
        grupoPaiId: body.grupoPaiId ?? null,
        tipo: body.tipo,
        natureza: despesa ? body.natureza : null,
        tipoGasto: despesa ? body.tipoGasto : null,
        ativa: body.ativa ?? true,
        createdBy: userId,
      },
    });
    return { data: dto(c), message: 'Categoria criada' };
  }

  async atualizar(id: string, body: AtualizarBody, userId: string) {
    const atual = await this.buscar(id);
    if (body.titulo !== undefined) await this.tituloLivre(body.titulo, id);
    if (body.grupoPaiId) await this.validarGrupo(body.grupoPaiId, atual.tipo, id);
    if (atual.tipo === 'DESPESA' && (body.natureza === null || body.tipoGasto === null)) {
      throw new BusinessRuleError('Categoria de despesa precisa de classificação');
    }
    const despesa = atual.tipo === 'DESPESA';
    const c = await this.prisma.categoriaFinanceira.update({
      where: { id },
      data: {
        ...(body.titulo !== undefined ? { titulo: body.titulo } : {}),
        ...(body.cor !== undefined ? { cor: body.cor } : {}),
        ...(body.grupoPaiId !== undefined ? { grupoPaiId: body.grupoPaiId } : {}),
        ...(despesa && body.natureza ? { natureza: body.natureza } : {}),
        ...(despesa && body.tipoGasto ? { tipoGasto: body.tipoGasto } : {}),
        ...(body.ativa !== undefined ? { ativa: body.ativa } : {}),
        updatedBy: userId,
      },
    });
    return { data: dto(c), message: 'Categoria atualizada' };
  }

  async remover(id: string, userId: string) {
    await this.buscar(id);
    const [lancamentos, titulos] = await Promise.all([
      this.prisma.despesaLancamento.count({ where: { categoriaId: id } }),
      this.prisma.tituloPagar.count({ where: { categoriaId: id } }),
    ]);
    if (lancamentos + titulos > 0) {
      throw new ConflictError('Categoria com lançamentos não pode ser excluída; inative-a');
    }
    if (await this.temFilhas(id)) throw new ConflictError('Categoria é grupo de outras categorias; mova-as antes');
    await this.prisma.categoriaFinanceira.update({
      where: { id },
      data: { deletedAt: new Date(), ativa: false, updatedBy: userId },
    });
    return { data: { id }, message: 'Categoria excluída' };
  }
}
