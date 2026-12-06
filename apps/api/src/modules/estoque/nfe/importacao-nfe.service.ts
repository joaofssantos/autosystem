import { Prisma, type PrismaClient, type Produto } from '@prisma/client';
import {
  buildMeta,
  ParametrosImportacaoNfeSchema,
  type ConfirmarImportacaoNfeSchema,
  type ImportacaoNfeResumoDTO,
  type ItemPreviaNfeDTO,
  type ListarImportacoesNfeQuerySchema,
  type OrigemCasamentoNfe,
  type ParametrosImportacaoNfe,
  type PreviaImportacaoNfeDTO,
  type ProdutoCasadoNfeDTO,
  type ResultadoImportacaoNfeDTO,
} from '@oficina/shared';
import type { z } from 'zod';

import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../../lib/errors.js';
import { CHAVE_FORNECEDOR_PECAS } from '../../financeiro/financeiro.seed.js';
import { categoriaDeDespesa } from '../../financeiro/pagar.service.js';
import { EstoqueService } from '../estoque.service.js';
import { custoDoItem, decodificar, parseNfe, type DuplicataNfe, type ItemNfe, type NotaNfe } from './nfe.parser.js';

type Body = z.infer<typeof ConfirmarImportacaoNfeSchema>;
type ListarQuery = z.infer<typeof ListarImportacoesNfeQuerySchema>;
type Db = PrismaClient | Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
const ZERO = new Decimal(0);

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');
const dinheiro = (d: Decimal) => d.toFixed(2);
const dataIso = (d: Date) => d.toISOString().slice(0, 10);
const paraData = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function formatarDocumento(d: string) {
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
}

function produtoDTO(p: Pick<Produto, 'id' | 'nome' | 'codigo' | 'unidade' | 'precoCompra' | 'precoVenda' | 'lucroPadrao'>): ProdutoCasadoNfeDTO {
  return {
    id: p.id,
    nome: p.nome,
    codigo: p.codigo,
    unidade: p.unidade,
    precoCompra: p.precoCompra.toFixed(4),
    precoVenda: p.precoVenda.toFixed(2),
    lucroPadrao: p.lucroPadrao ? p.lucroPadrao.toString() : null,
  };
}

interface Casamento {
  origem: OrigemCasamentoNfe;
  produto: Pick<Produto, 'id' | 'nome' | 'codigo' | 'unidade' | 'precoCompra' | 'precoVenda' | 'lucroPadrao'>;
}

const SELECAO_PRODUTO = {
  id: true,
  nome: true,
  codigo: true,
  unidade: true,
  precoCompra: true,
  precoVenda: true,
  lucroPadrao: true,
} satisfies Prisma.ProdutoSelect;

/** Recusa (422) a nota emitida para outra oficina; devolve o aviso quando a oficina não tem CNPJ configurado. */
async function conferirDestinatario(db: Db, nota: NotaNfe): Promise<string | null> {
  const config = await db.configuracao.findFirst({ select: { cnpj: true } });
  const meu = digitos(config?.cnpj);
  if (!meu) return 'O CNPJ da oficina não está configurado: não foi possível conferir o destinatário da nota.';
  if (nota.destinatario.documento !== meu) throw new BusinessRuleError('Esta nota não foi emitida para a sua oficina');
  return null;
}

async function fornecedorPorDocumento(db: Db, documento: string) {
  const rows = await db.$queryRaw<Array<{ id: string; nome: string }>>`
    SELECT id, nome FROM fornecedores
     WHERE deleted_at IS NULL AND regexp_replace(coalesce(documento, ''), ${'\\D'}, '', 'g') = ${documento}
     ORDER BY created_at ASC LIMIT 1`;
  return rows[0] ?? null;
}

/** EAN → código do fornecedor → nome normalizado idêntico. Sem fuzzy. Cada tentativa só vale se for inequívoca. */
async function casarItens(db: Db, itens: ItemNfe[], fornecedorId: string | null) {
  const ativo = { deletedAt: null, ativo: true } as const;
  const eans = [...new Set(itens.map((i) => i.ean).filter((e): e is string => !!e))];
  const porEan = new Map<string, Casamento['produto']>();
  if (eans.length > 0) {
    for (const p of await db.produto.findMany({ where: { ...ativo, codigo: { in: eans } }, select: SELECAO_PRODUTO })) {
      porEan.set(p.codigo!, p);
    }
  }

  const porCodigoForn = new Map<string, Casamento['produto'][]>();
  if (fornecedorId) {
    const vinculos = await db.produtoFornecedor.findMany({
      where: { fornecedorId, codigoFornecedor: { in: itens.map((i) => i.cProd) }, produto: ativo },
      select: { codigoFornecedor: true, produto: { select: SELECAO_PRODUTO } },
    });
    for (const v of vinculos) {
      const lista = porCodigoForn.get(v.codigoFornecedor!) ?? [];
      lista.push(v.produto);
      porCodigoForn.set(v.codigoFornecedor!, lista);
    }
  }

  const nomes = new Set(itens.map((i) => normalizar(i.xProd)));
  const porNome = new Map<string, Casamento['produto'][]>();
  for (const p of await db.produto.findMany({ where: ativo, select: SELECAO_PRODUTO })) {
    const n = normalizar(p.nome);
    if (!nomes.has(n)) continue;
    const lista = porNome.get(n) ?? [];
    lista.push(p);
    porNome.set(n, lista);
  }

  const unico = <T,>(l: T[] | undefined) => (l && l.length === 1 ? l[0] : undefined);
  const resultado = new Map<number, Casamento>();
  for (const item of itens) {
    const e = item.ean ? porEan.get(item.ean) : undefined;
    const c = unico(porCodigoForn.get(item.cProd));
    const n = unico(porNome.get(normalizar(item.xProd)));
    if (e) resultado.set(item.nItem, { origem: 'EAN', produto: e });
    else if (c) resultado.set(item.nItem, { origem: 'CODIGO_FORNECEDOR', produto: c });
    else if (n) resultado.set(item.nItem, { origem: 'NOME', produto: n });
  }
  return resultado;
}

async function categoriaMarcada(db: Db) {
  return db.categoriaFinanceira.findFirst({
    where: { chaveSistema: CHAVE_FORNECEDOR_PECAS, deletedAt: null, ativa: true, tipo: 'DESPESA' },
    select: { id: true, titulo: true },
  });
}

/** Duplicatas da nota; sem cobr/dup, um título à vista com vencimento = emissão. */
function duplicatasDaNota(nota: NotaNfe): { lista: DuplicataNfe[]; sinteticas: boolean } {
  if (nota.duplicatas.length > 0) return { lista: nota.duplicatas, sinteticas: false };
  return { lista: [{ numero: '001', vencimento: nota.emissao, valor: nota.valorNF }], sinteticas: true };
}

export class ImportacaoNfeService {
  constructor(private prisma: PrismaClient) {}

  // ------------------------------------------------------------------ prévia (não grava nada)

  async previa(bytes: Buffer, parametrosBrutos: unknown): Promise<{ data: PreviaImportacaoNfeDTO }> {
    const parametros = ParametrosImportacaoNfeSchema.parse(parametrosBrutos ?? {});
    const nota = parseNfe(bytes);
    const db = this.prisma;
    const avisos: string[] = [];

    const jaImportada = await db.importacaoNfe.findUnique({ where: { chave: nota.chave }, select: { id: true } });
    if (jaImportada) throw new ConflictError('Esta nota já foi importada');
    const avisoDest = await conferirDestinatario(db, nota);
    if (avisoDest) avisos.push(avisoDest);

    const fornecedor = await fornecedorPorDocumento(db, nota.emitente.documento);
    const casamentos = await casarItens(db, nota.itens, fornecedor?.id ?? null);
    const estoque = new EstoqueService(db);

    const itens: ItemPreviaNfeDTO[] = [];
    const codigosUsados = new Set<string>();
    for (const item of nota.itens) {
      const custo = custoDoItem(item, parametros.considerarDesconto);
      const c = casamentos.get(item.nItem) ?? null;
      let novoCusto: string | null = null;
      let novoPreco: string | null = null;
      if (c && parametros.atualizacao !== 'NENHUM') {
        novoCusto = custo.unitario.toFixed(4);
        if (parametros.atualizacao === 'CUSTO_E_PRECO') {
          const pv = await estoque.precoPorRegra(db, c.produto.lucroPadrao, custo.unitario.toNumber());
          if (pv !== undefined) novoPreco = pv.toFixed(2);
          else if (c.produto.lucroPadrao === null) {
            avisos.push(`Item ${item.nItem} (${item.xProd}): o produto não tem lucro padrão; o preço de venda não muda.`);
          }
        }
      }
      let codigoProposto: string | null = null;
      if (!c) {
        codigoProposto = await this.codigoLivre(db, item, codigosUsados);
        if (codigoProposto) codigosUsados.add(codigoProposto);
        if (item.ean && !item.eanValido) {
          avisos.push(`Item ${item.nItem} (${item.xProd}): o EAN ${item.ean} tem dígito verificador inválido e não será usado como código.`);
        }
      }
      const acaoProposta = c ? 'VINCULAR' : parametros.casamentoPadrao;
      if (acaoProposta === 'IGNORAR') {
        avisos.push(`Item ${item.nItem} (${item.xProd}) não entra no estoque, mas o valor continua na conta a pagar.`);
      }
      itens.push({
        nItem: item.nItem,
        cProd: item.cProd,
        ean: item.ean,
        xProd: item.xProd,
        ncm: item.ncm,
        unidade: item.unidade,
        quantidade: item.qCom.toString(),
        custoTotal: dinheiro(custo.total),
        custoUnitario: custo.unitario.toFixed(4),
        casamento: c ? { origem: c.origem, produto: produtoDTO(c.produto) } : null,
        acaoProposta,
        novoCusto,
        novoPrecoVenda: novoPreco,
        codigoProposto,
      });
    }

    const { lista: duplicatas, sinteticas } = duplicatasDaNota(nota);
    const somaDuplicatas = duplicatas.reduce((a, d) => a.plus(d.valor), ZERO);
    const somaItens = nota.itens.reduce((a, i) => a.plus(custoDoItem(i, parametros.considerarDesconto).total), ZERO);
    if (sinteticas) avisos.push('A nota não traz duplicatas: foi proposto um título à vista com vencimento na data de emissão (você pode ajustar).');
    else if (!somaDuplicatas.equals(nota.valorNF)) {
      avisos.push(`A soma das duplicatas (R$ ${dinheiro(somaDuplicatas)}) é diferente do valor da nota (R$ ${dinheiro(nota.valorNF)}); a conta segue as duplicatas.`);
    }
    const totalDesconto = nota.itens.reduce((a, i) => a.plus(i.vDesc), ZERO);
    if (totalDesconto.gt(0) && !parametros.considerarDesconto) {
      avisos.push(`A nota tem R$ ${dinheiro(totalDesconto)} de desconto que NÃO foi abatido do custo (parâmetro "considerar desconto" desligado).`);
    }
    const categoria = await categoriaMarcada(db);
    if (parametros.lancarFinanceiro && !categoria) {
      avisos.push('Nenhuma categoria de despesa está marcada como "Fornecedor / compra de peças": escolha a categoria da conta a pagar.');
    }

    return {
      data: {
        chave: nota.chave,
        numero: nota.numero,
        serie: nota.serie,
        emissao: nota.emissao,
        valorNF: dinheiro(nota.valorNF),
        fornecedor: {
          id: fornecedor?.id ?? null,
          documento: nota.emitente.documento,
          nome: fornecedor?.nome ?? nota.emitente.nome,
          existente: !!fornecedor,
        },
        itens,
        duplicatas: duplicatas.map((d) => ({ numero: d.numero, vencimento: d.vencimento, valor: dinheiro(d.valor) })),
        duplicatasSinteticas: sinteticas,
        somaItens: dinheiro(somaItens),
        somaDuplicatas: dinheiro(somaDuplicatas),
        categoriaFornecedor: categoria,
        avisos,
        parametros,
      },
    };
  }

  /** Código do produto novo: o EAN, se for GTIN válido e ainda livre (inclui excluídos: `codigo` é único). */
  private async codigoLivre(db: Db, item: ItemNfe, jaUsados: Set<string>): Promise<string | null> {
    if (!item.ean || !item.eanValido || jaUsados.has(item.ean)) return null;
    const existe = await db.produto.findFirst({ where: { codigo: item.ean }, select: { id: true } });
    return existe ? null : item.ean;
  }

  // ------------------------------------------------------------------ confirmação (1 transação)

  async confirmar(body: Body, userId: string): Promise<{ data: ResultadoImportacaoNfeDTO; message: string }> {
    // Mesmos bytes da prévia → mesma leitura e encoding (ISO-8859-1 incluso).
    const bytes = Buffer.from(body.xmlBase64, 'base64');
    const nota = parseNfe(bytes);
    const xmlTexto = decodificar(bytes);
    if (nota.chave !== body.chave) throw new ValidationError('A chave informada não confere com a do XML enviado');
    const parametros = body.parametros;

    const decisoes = new Map(body.itens.map((d) => [d.nItem, d]));
    if (decisoes.size !== body.itens.length) throw new ValidationError('Há itens repetidos nas decisões');
    for (const item of nota.itens) {
      const d = decisoes.get(item.nItem);
      if (!d) throw new ValidationError(`Falta a decisão do item ${item.nItem}`);
      if (d.acao === 'VINCULAR' && !d.produtoId) throw new ValidationError(`O item ${item.nItem} precisa de um produto para vincular`);
      if (d.acao === 'CRIAR' && !(d.lucroPadrao != null && d.lucroPadrao > 0)) {
        throw new BusinessRuleError(
          `Item ${item.nItem} (${item.xProd}): informe o lucro padrão (maior que 0) para calcular o preço de venda do produto novo; sem ele o preço de venda ficaria zerado`,
        );
      }
    }
    for (const nItem of decisoes.keys()) {
      if (!nota.itens.some((i) => i.nItem === nItem)) throw new ValidationError(`O item ${nItem} não existe na nota`);
    }

    const { lista: duplicatasXml } = duplicatasDaNota(nota);
    const emissao = paraData(nota.emissao);
    const minimo = new Date(emissao);
    minimo.setUTCFullYear(minimo.getUTCFullYear() - 1);
    const maximo = new Date(emissao);
    maximo.setUTCFullYear(maximo.getUTCFullYear() + 10);
    const duplicatas: DuplicataNfe[] = body.duplicatas
      ? body.duplicatas.map((d) => {
          const venc = paraData(d.vencimento);
          if (Number.isNaN(venc.getTime()) || dataIso(venc) !== d.vencimento) {
            throw new ValidationError(`Vencimento inválido na duplicata ${d.numero}`);
          }
          if (venc < minimo || venc > maximo) {
            throw new ValidationError(`Vencimento da duplicata ${d.numero} fora do prazo aceito (de 1 ano antes até 10 anos depois da emissão)`);
          }
          const valor = new Decimal(String(d.valor));
          if (!valor.gt(0)) throw new ValidationError(`O valor da duplicata ${d.numero} precisa ser maior que zero`);
          return { numero: d.numero, vencimento: d.vencimento, valor };
        })
      : duplicatasXml;

    try {
      const resultado = await this.prisma.$transaction(
        (tx) => this.gravar(tx, nota, xmlTexto, body, parametros, decisoes, duplicatas, userId),
        { timeout: 120_000, maxWait: 30_000 },
      );
      return { data: resultado, message: 'Nota importada' };
    } catch (e) {
      // Rede de segurança: a unicidade da chave também vale no banco (corrida que escapasse do lock).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && String(e.meta?.target ?? '').includes('chave')) {
        throw new ConflictError('Esta nota já foi importada');
      }
      throw e;
    }
  }

  private async gravar(
    tx: Prisma.TransactionClient,
    nota: NotaNfe,
    xmlTexto: string,
    body: Body,
    parametros: ParametrosImportacaoNfe,
    decisoes: Map<number, Body['itens'][number]>,
    duplicatas: DuplicataNfe[],
    userId: string,
  ): Promise<ResultadoImportacaoNfeDTO> {
    // Serializa a mesma chave: a segunda confirmação espera, vê a importação gravada e recebe 409.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'nfe_importacao:'} || current_schema() || ${':' + nota.chave}))`;
    if (await tx.importacaoNfe.findUnique({ where: { chave: nota.chave }, select: { id: true } })) {
      throw new ConflictError('Esta nota já foi importada');
    }
    await conferirDestinatario(tx, nota);

    // Fornecedor: casa pelo documento (só dígitos) ou cria com os dados do XML.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'nfe_fornecedor:'} || current_schema() || ${':' + nota.emitente.documento}))`;
    let fornecedor = await fornecedorPorDocumento(tx, nota.emitente.documento);
    const fornecedorCriado = !fornecedor;
    if (!fornecedor) {
      fornecedor = await tx.fornecedor.create({
        data: {
          nome: nota.emitente.nome,
          documento: formatarDocumento(nota.emitente.documento),
          telefone: nota.emitente.telefone,
          email: nota.emitente.email,
          createdBy: userId,
        },
        select: { id: true, nome: true },
      });
    }

    const somaDuplicatas = duplicatas.reduce((a, d) => a.plus(d.valor), ZERO);
    let categoriaId: string | null = null;
    if (parametros.lancarFinanceiro) {
      categoriaId = body.categoriaId ?? (await categoriaMarcada(tx))?.id ?? null;
      if (!categoriaId) throw new BusinessRuleError('Escolha a categoria de despesa da conta a pagar');
      await categoriaDeDespesa(tx, categoriaId);
    }

    const importacao = await tx.importacaoNfe.create({
      data: {
        chave: nota.chave,
        numero: nota.numero,
        serie: nota.serie,
        emissao: paraData(nota.emissao),
        fornecedorId: fornecedor.id,
        fornecedorNome: fornecedor.nome,
        valorNf: nota.valorNF,
        parametros: parametros as unknown as Prisma.InputJsonValue,
        xml: xmlTexto,
        userId,
      },
      select: { id: true },
    });

    const estoque = new EstoqueService(tx);
    const rotuloNota = `NF-e ${nota.numero}/${nota.serie}`;
    const movimentacoes: ResultadoImportacaoNfeDTO['movimentacoes'] = [];
    let produtosCriados = 0;
    const codigosUsados = new Set<string>();

    for (const item of nota.itens) {
      const d = decisoes.get(item.nItem)!;
      if (d.acao === 'IGNORAR') continue;
      const custo = custoDoItem(item, parametros.considerarDesconto).unitario;
      let produtoId: string;
      let produtoNome: string;

      if (d.acao === 'CRIAR') {
        const codigo = await this.codigoLivre(tx, item, codigosUsados);
        if (codigo) codigosUsados.add(codigo);
        let pv = ZERO;
        let lucro: Prisma.Decimal | null = null;
        if (d.lucroPadrao != null) {
          lucro = new Decimal(String(d.lucroPadrao));
          const calculado = await estoque.precoPorRegra(tx, lucro, custo.toNumber());
          if (calculado === undefined) throw new BusinessRuleError(`Item ${item.nItem}: o lucro padrão informado não vale no método de preço da oficina`);
          pv = new Decimal(calculado);
        }
        if (!pv.gt(0)) {
          throw new BusinessRuleError(`Item ${item.nItem} (${item.xProd}): o preço de venda calculado é zero; informe um lucro padrão maior que 0`);
        }
        const novo = await tx.produto.create({
          data: {
            nome: item.xProd.slice(0, 200),
            codigo,
            categoria: d.categoria ?? 'PECA',
            unidade: item.unidade.slice(0, 10),
            ncm: item.ncm,
            precoCompra: custo,
            precoVenda: pv,
            lucroPadrao: lucro,
            createdBy: userId,
          },
          select: { id: true, nome: true },
        });
        produtoId = novo.id;
        produtoNome = novo.nome;
        produtosCriados += 1;
      } else {
        await tx.$queryRaw`SELECT id FROM produtos WHERE id = ${d.produtoId!} FOR UPDATE`;
        const produto = await tx.produto.findFirst({ where: { id: d.produtoId!, deletedAt: null, ativo: true } });
        if (!produto) throw new BusinessRuleError(`Item ${item.nItem}: produto inexistente ou inativo`);
        produtoId = produto.id;
        produtoNome = produto.nome;
        if (parametros.atualizacao !== 'NENHUM') {
          const pv = parametros.atualizacao === 'CUSTO_E_PRECO' ? await estoque.precoPorRegra(tx, produto.lucroPadrao, custo.toNumber()) : undefined;
          await tx.produto.update({
            where: { id: produto.id },
            data: { precoCompra: custo, ...(pv !== undefined ? { precoVenda: new Decimal(pv) } : {}), updatedBy: userId },
          });
        }
      }

      const mov = await estoque.registrarMovimentacao(
        {
          produtoId,
          tipo: 'ENTRADA',
          quantidade: item.qCom.toNumber(),
          custo: custo.toNumber(),
          motivo: `${rotuloNota} — ${fornecedor.nome}`.slice(0, 250),
        },
        userId,
        { importacaoNfeId: importacao.id },
      );
      movimentacoes.push({
        id: mov.data.id,
        produtoId,
        produtoNome,
        quantidade: item.qCom.toString(),
        custo: custo.toFixed(4),
      });

      // A próxima nota do mesmo fornecedor casa sozinha.
      await tx.produtoFornecedor.upsert({
        where: { produtoId_fornecedorId: { produtoId, fornecedorId: fornecedor.id } },
        create: { produtoId, fornecedorId: fornecedor.id, codigoFornecedor: item.cProd, precoUltimo: custo },
        update: { codigoFornecedor: item.cProd, precoUltimo: custo },
      });
    }

    const titulos: ResultadoImportacaoNfeDTO['titulos'] = [];
    if (parametros.lancarFinanceiro && categoriaId) {
      const descricao = `${rotuloNota} — ${fornecedor.nome}`.slice(0, 200);
      const ordenadas = [...duplicatas].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      const n = ordenadas.length;
      const lancamento = await tx.despesaLancamento.create({
        data: {
          descricao,
          fornecedorId: fornecedor.id,
          categoriaId,
          valor: somaDuplicatas,
          dataCompetencia: paraData(nota.emissao),
          primeiroVencimento: paraData(ordenadas[0]!.vencimento),
          observacoes: `Importada da NF-e, chave ${nota.chave}`,
          modo: n === 1 ? 'AVISTA' : 'PARCELADO',
          totalParcelas: n,
          createdBy: userId,
        },
        select: { id: true },
      });
      for (const [i, dup] of ordenadas.entries()) {
        const t = await tx.tituloPagar.create({
          data: {
            lancamentoId: lancamento.id,
            numeroParcela: i + 1,
            descricao: n > 1 ? `${descricao} (${i + 1}/${n})` : descricao,
            categoriaId,
            valor: dup.valor,
            vencimento: paraData(dup.vencimento),
            dataCompetencia: paraData(nota.emissao),
            importacaoNfeId: importacao.id,
          },
          select: { id: true },
        });
        titulos.push({ id: t.id, numeroParcela: i + 1, vencimento: dup.vencimento, valor: dinheiro(dup.valor) });
      }
    }

    return {
      id: importacao.id,
      chave: nota.chave,
      fornecedorId: fornecedor.id,
      fornecedorCriado,
      movimentacoes,
      titulos,
      produtosCriados,
    };
  }

  // ------------------------------------------------------------------ lista e detalhe

  async listar(params: ListarQuery) {
    const [total, rows] = await Promise.all([
      this.prisma.importacaoNfe.count(),
      this.prisma.importacaoNfe.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        select: {
          id: true,
          chave: true,
          numero: true,
          serie: true,
          emissao: true,
          fornecedorId: true,
          fornecedorNome: true,
          valorNf: true,
          createdAt: true,
          userId: true,
          _count: { select: { movimentacoes: true, titulos: true } },
        },
      }),
    ]);
    const data: ImportacaoNfeResumoDTO[] = rows.map((r) => ({
      id: r.id,
      chave: r.chave,
      numero: r.numero,
      serie: r.serie,
      emissao: dataIso(r.emissao),
      fornecedor: { id: r.fornecedorId, nome: r.fornecedorNome },
      valorNf: dinheiro(r.valorNf),
      createdAt: r.createdAt.toISOString(),
      userId: r.userId,
      movimentacoes: r._count.movimentacoes,
      titulos: r._count.titulos,
    }));
    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async detalhar(id: string) {
    const r = await this.prisma.importacaoNfe.findUnique({
      where: { id },
      select: {
        id: true,
        chave: true,
        numero: true,
        serie: true,
        emissao: true,
        fornecedorId: true,
        fornecedorNome: true,
        valorNf: true,
        parametros: true,
        createdAt: true,
        userId: true,
        movimentacoes: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, produtoId: true, quantidade: true, custo: true, produto: { select: { nome: true } } },
        },
        titulos: {
          orderBy: { numeroParcela: 'asc' },
          select: { id: true, lancamentoId: true, numeroParcela: true, vencimento: true, valor: true, situacao: true },
        },
      },
    });
    if (!r) throw new NotFoundError('Importação não encontrada');
    return {
      data: {
        id: r.id,
        chave: r.chave,
        numero: r.numero,
        serie: r.serie,
        emissao: dataIso(r.emissao),
        fornecedor: { id: r.fornecedorId, nome: r.fornecedorNome },
        valorNf: dinheiro(r.valorNf),
        parametros: r.parametros,
        createdAt: r.createdAt.toISOString(),
        userId: r.userId,
        movimentacoes: r.movimentacoes.map((m) => ({
          id: m.id,
          produtoId: m.produtoId,
          produtoNome: m.produto.nome,
          quantidade: m.quantidade.toString(),
          custo: m.custo ? m.custo.toFixed(4) : null,
        })),
        titulos: r.titulos.map((t) => ({
          id: t.id,
          lancamentoId: t.lancamentoId,
          numeroParcela: t.numeroParcela,
          vencimento: dataIso(t.vencimento),
          valor: dinheiro(t.valor),
          situacao: t.situacao,
        })),
      },
    };
  }
}
