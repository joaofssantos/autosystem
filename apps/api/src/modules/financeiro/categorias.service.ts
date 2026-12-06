import type { CategoriaFinanceira, PrismaClient } from '@prisma/client';
import type {
  AtualizarCategoriaFinanceiraSchema,
  CategoriaFinanceiraDTO,
  CategoriaFinanceiraSchema,
} from '@oficina/shared';
import type { z } from 'zod';

import { CHAVE_COMISSAO } from './financeiro.seed.js';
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
    grupoDre: c.grupoDre,
    ativa: c.ativa,
    comissao: c.chaveSistema === CHAVE_COMISSAO,
    chaveSistema: c.chaveSistema,
  };
}

const ROTULO_MARCA: Record<string, string> = { COMISSAO_FUNCIONARIO: 'Comissões', FORNECEDOR_PECAS: 'Compra de peças', IMPOSTOS: 'Impostos' };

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
        grupoDre: body.grupoDre ?? null,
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
        ...(body.grupoDre !== undefined ? { grupoDre: body.grupoDre } : {}),
        ...(body.ativa !== undefined ? { ativa: body.ativa } : {}),
        updatedBy: userId,
      },
    });
    return { data: dto(c), message: 'Categoria atualizada' };
  }

  /** Minor 2 (W2-9): o dono marca qual categoria de despesa é a "de comissões" (no máximo uma; marcar outra move a marca). */
  async definirComissao(id: string, comissao: boolean, userId: string) {
    const r = await this.definirMarca(id, CHAVE_COMISSAO, comissao, userId);
    return { data: r.data, message: comissao ? 'Categoria de comissões definida' : 'Categoria de comissões desmarcada' };
  }

  /**
   * Marcação estável de sistema (comissões, fornecedor de peças, impostos): no máximo uma categoria por chave;
   * marcar outra move a marca. K1 (W2-6) generalizou a de comissões.
   */
  async definirMarca(id: string, chave: string, marcada: boolean, userId: string) {
    await this.buscar(id);
    const c = await this.prisma.$transaction(async (tx) => {
      // J1 (W2-7): duas marcações opostas e simultâneas travavam as linhas em ordens inversas (deadlock 40P01 → 500).
      // O lock consultivo da transação serializa as trocas de marca; a ordem das linhas deixa de importar.
      // K3 (W2-6): a chave inclui o schema do tenant — o lock é por banco, e oficinas diferentes não se esperam.
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext('categoria_sistema:' || current_schema()))`);
      // L1 (W2-4): a leitura que decide é a de DENTRO do lock — antes dele, marcações simultâneas de chaves diferentes
      // na mesma categoria passavam todas e o tenant ficava sem a categoria da chave que perdeu.
      const atual = await tx.categoriaFinanceira.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundError('Categoria não encontrada');
      if (marcada && atual.tipo !== 'DESPESA') throw new BusinessRuleError('Só categoria de despesa pode receber esta marcação');
      // Uma categoria carrega uma marca só: trocar de uma para outra em silêncio mudaria o DRE sem o dono perceber.
      if (marcada && atual.chaveSistema && atual.chaveSistema !== chave) {
        throw new BusinessRuleError(`Esta categoria já está marcada como ${ROTULO_MARCA[atual.chaveSistema] ?? atual.chaveSistema}; desmarque antes`);
      }
      if (!marcada) {
        if (atual.chaveSistema !== chave) return atual;
        return tx.categoriaFinanceira.update({ where: { id }, data: { chaveSistema: null, updatedBy: userId } });
      }
      await tx.categoriaFinanceira.updateMany({ where: { chaveSistema: chave, id: { not: id } }, data: { chaveSistema: null, updatedBy: userId } });
      return tx.categoriaFinanceira.update({ where: { id }, data: { chaveSistema: chave, updatedBy: userId } });
    });
    return { data: dto(c), message: marcada ? 'Categoria marcada' : 'Marcação removida' };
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
