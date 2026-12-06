import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar, urlDoSchema } from './helpers/tenants.js';
import {
  CNPJ_DESTINATARIO,
  CNPJ_EMITENTE,
  CNPJ_OUTRO,
  DUPLICATAS_NOTA_5,
  EAN_FILTRO,
  EAN_PALHETA,
  ITENS_NOTA_5,
  cnpj,
  montarNfe,
} from './fixtures/nfe/montar-nfe.js';

// W2-4 — importação do XML da NF-e de compra (D-W24-1..13). Fixtures SINTÉTICAS (test/fixtures/nfe).

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: sub ?? `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const T1 = `tenant_nfe_${RUN}`;
const T2 = `tenant_nfe2_${RUN}`;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'nfe');
const fixture = (n: string) => readFileSync(path.join(dir, n), 'utf8');
const fmtCnpj = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

let app: FastifyInstance;
let db: PrismaClient;
let db2: PrismaClient;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mecanico = de('mechanic');
const owner2 = de('owner', T2);

const BASE = '/api/v1/estoque/importacao-nfe';

function multipart(xml: string | Buffer, nome = 'nota.xml') {
  const b = `----nfe${randomUUID()}`;
  const corpo = Buffer.concat([
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="arquivo"; filename="${nome}"\r\nContent-Type: text/xml\r\n\r\n`),
    Buffer.isBuffer(xml) ? xml : Buffer.from(xml, 'utf8'),
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);
  return { corpo, tipo: `multipart/form-data; boundary=${b}` };
}

async function previa(xml: string | Buffer, query = '', role = 'owner', schema = T1, nome?: string) {
  const { corpo, tipo } = multipart(xml, nome);
  return app.inject({
    method: 'POST',
    url: `${BASE}/previa${query}`,
    headers: { authorization: `Bearer teste:${role}:${schema}`, 'content-type': tipo },
    payload: corpo,
  });
}

type Decisao = { nItem: number; acao: 'VINCULAR' | 'CRIAR' | 'IGNORAR'; produtoId?: string; lucroPadrao?: number | null };
function confirmar(xml: string | Buffer, chave: string, itens: Decisao[], extra: Record<string, unknown> = {}, api = owner) {
  // Rodada 2 (M1): produto novo precisa de lucro padrão; o helper põe 30% quando o teste não se importa com isso.
  const decisoes = itens.map((d) => (d.acao === 'CRIAR' && !('lucroPadrao' in d) ? { ...d, lucroPadrao: 30 } : d));
  return api.raw('POST', `${BASE}/confirmar`, { chave, xmlBase64: Buffer.from(xml).toString('base64'), itens: decisoes, ...extra });
}

const chaveDe = (xml: string) => /Id="NFe(\d{44})"/.exec(xml)![1];

async function contagens(c: PrismaClient = db) {
  const n = async (t: string) => Number((await c.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM ${t}`))[0].n);
  return {
    importacoes: await n('importacoes_nfe'),
    produtos: await n('produtos'),
    movimentacoes: await n('movimentacoes_estoque'),
    fornecedores: await n('fornecedores'),
    lancamentos: await n('despesas_lancamentos'),
    titulos: await n('titulos_pagar'),
    vinculos: await n('produto_fornecedores'),
  };
}

let fornecedorId: string;
let pFiltro: string;
let pPastilha: string;
let pOleo: string;
let categoriaPecas: string;
let categoriaOutra: string;

async function produto(extra: Record<string, unknown>, estoque: number, custo: number) {
  const p = await owner.call('/api/v1/estoque/produtos', { categoria: 'PECA', ...extra });
  await owner.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: estoque, custo });
  return p.id as string;
}
const buscarProduto = async (id: string) => (await owner.get(`/api/v1/estoque/produtos/${id}`)).data.produto;

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T1) } } });
  db2 = new PrismaClient({ datasources: { db: { url: urlDoSchema(T2) } } });
  app = (await import('../src/server.js')).app;
  await app.ready();

  await db.configuracao.create({ data: { nomeOficina: 'Oficina NF-e', cnpj: fmtCnpj(CNPJ_DESTINATARIO) } });
  categoriaPecas = (
    await db.categoriaFinanceira.create({ data: { titulo: 'Fornecedor', tipo: 'DESPESA', natureza: 'VARIAVEL', chaveSistema: 'FORNECEDOR_PECAS' } })
  ).id;
  categoriaOutra = (await db.categoriaFinanceira.create({ data: { titulo: 'Outra despesa', tipo: 'DESPESA', natureza: 'VARIAVEL' } })).id;

  // Fornecedor já cadastrado, com o CNPJ MASCARADO (o casamento compara só os dígitos).
  fornecedorId = (await owner.call('/api/v1/fornecedores', { nome: 'Auto Peças Modelo (cadastro antigo)', documento: fmtCnpj(CNPJ_EMITENTE) })).id;
  pFiltro = await produto({ nome: 'Filtro de óleo A', codigo: EAN_FILTRO, precoCompra: 18, precoVenda: 30, lucroPadrao: 40 }, 5, 18);
  pPastilha = await produto({ nome: 'Pastilha de freio (cadastro)', precoCompra: 50, precoVenda: 80, lucroPadrao: 35 }, 2, 50);
  await db.produtoFornecedor.create({ data: { produtoId: pPastilha, fornecedorId, codigoFornecedor: 'PF-100', precoUltimo: 50 } });
  pOleo = await produto({ nome: 'Óleo 5W30 sintético 1L', precoCompra: 30, precoVenda: 55 }, 1, 30);
}, 240000);

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
  await db2?.$disconnect();
});

describe('prévia (D-W24-1/5/6/7/8) — não grava nada', () => {
  it('propõe o casamento por EAN, código do fornecedor e nome; mostra custo e PV atuais → novos; e NÃO grava', async () => {
    const antes = await contagens();
    const r = await previa(fixture('nota-5-itens.xml'));
    expect(r.statusCode, r.payload).toBe(200);
    const p = json(r).data;
    expect(await contagens()).toEqual(antes);

    expect(p.fornecedor).toMatchObject({ existente: true, id: fornecedorId, documento: CNPJ_EMITENTE });
    expect(p.valorNF).toBe('779.28');
    expect(p.itens.map((i: any) => i.casamento?.origem ?? null)).toEqual(['EAN', 'CODIGO_FORNECEDOR', 'NOME', null, null]);
    expect(p.itens.map((i: any) => i.acaoProposta)).toEqual(['VINCULAR', 'VINCULAR', 'VINCULAR', 'CRIAR', 'CRIAR']);
    // Contas à mão (sem desconto): 215/10, 240,40/4, 208/6, 96/2, 39,88/3.
    expect(p.itens.map((i: any) => i.custoUnitario)).toEqual(['21.5000', '60.1000', '34.6667', '48.0000', '13.2933']);
    expect(p.itens.map((i: any) => i.custoTotal)).toEqual(['215.00', '240.40', '208.00', '96.00', '39.88']);
    expect(p.somaItens).toBe('799.28');
    // PV pela regra de margem (W1-12): 21,5/(1−0,40) = 35,83; 60,10/(1−0,35) = 92,46; óleo sem lucro padrão: PV não muda.
    expect(p.itens.map((i: any) => i.novoPrecoVenda)).toEqual(['35.83', '92.46', null, null, null]);
    expect(p.itens[0].casamento.produto).toMatchObject({ precoCompra: '18.0000', precoVenda: '30.00' });
    expect(p.itens[3].codigoProposto).toBe(EAN_PALHETA);
    expect(p.itens[4].codigoProposto).toBeNull();
    expect(p.duplicatas).toEqual(DUPLICATAS_NOTA_5.map((d) => ({ numero: d.nDup, vencimento: d.dVenc, valor: d.vDup })));
    expect(p.categoriaFornecedor).toMatchObject({ id: categoriaPecas });
    expect(p.avisos.join(' | ')).toMatch(/R\$ 20\.00 de desconto que NÃO foi abatido/);
    expect(p.avisos.join(' | ')).toMatch(/Óleo|OL-5W30|Oleo/i);
  });

  it('considerarDesconto=true abate o vDesc do item (55,10) e muda a soma para o vNF', async () => {
    const p = json(await previa(fixture('nota-5-itens.xml'), '?considerarDesconto=true')).data;
    expect(p.itens[1].custoUnitario).toBe('55.1000');
    expect(p.somaItens).toBe('779.28');
  });

  it('parâmetro de atualização (c) não propõe custo nem PV novos; casamentoPadrao=IGNORAR propõe ignorar', async () => {
    const p = json(await previa(fixture('nota-5-itens.xml'), '?atualizacao=NENHUM&casamentoPadrao=IGNORAR')).data;
    expect(p.itens.map((i: any) => i.novoCusto)).toEqual([null, null, null, null, null]);
    expect(p.itens.map((i: any) => i.acaoProposta)).toEqual(['VINCULAR', 'VINCULAR', 'VINCULAR', 'IGNORAR', 'IGNORAR']);
    expect(p.avisos.join(' | ')).toMatch(/continua na conta a pagar/);
  });

  it('sem cobr: 1 título à vista no dia da emissão; fornecedor novo é indicado como novo', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '7001', cnpjEmitente: cnpj('556677880001') });
    const p = json(await previa(xml)).data;
    expect(p.duplicatasSinteticas).toBe(true);
    expect(p.duplicatas).toEqual([{ numero: '001', vencimento: '2026-12-05', valor: '215.00' }]);
    expect(p.fornecedor).toMatchObject({ existente: false, id: null });
  });

  it('soma das duplicatas diferente do vNF → aviso (a conta segue as duplicatas)', async () => {
    const xml = montarNfe({
      itens: [ITENS_NOTA_5[0]],
      numero: '7002',
      duplicatas: [
        { nDup: '1', dVenc: '2026-12-30', vDup: '100.00' },
        { nDup: '2', dVenc: '2027-01-30', vDup: '100.00' },
      ],
    });
    const p = json(await previa(xml)).data;
    expect(p.avisos.join(' | ')).toMatch(/soma das duplicatas \(R\$ 200\.00\).*valor da nota \(R\$ 215\.00\)/);
  });
});

describe('segurança e erros na rota (D-W24-2/3/4)', () => {
  const sem_efeito = async (fn: () => Promise<{ statusCode: number; payload: string }>, status: number) => {
    const antes = await contagens();
    const r = await fn();
    expect(r.statusCode, r.payload).toBe(status);
    expect(await contagens()).toEqual(antes);
    return json(r).error;
  };

  it('XXE de arquivo local e de URL → 400, sem ecoar o conteúdo do arquivo', async () => {
    for (const f of ['xxe-arquivo-local.xml', 'xxe-url-externa.xml']) {
      const e = await sem_efeito(() => previa(fixture(f)), 400);
      expect(e.message).toMatch(/DOCTYPE/i);
      expect(JSON.stringify(e)).not.toMatch(/root:|daemon/);
    }
  });

  it('o mesmo XML com DOCTYPE na confirmação → 400', async () => {
    const xml = fixture('xxe-arquivo-local.xml');
    const r = await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }]);
    expect(r.statusCode).toBe(400);
  });

  it('arquivo acima de 2 MB → 400/413 e nada gravado', async () => {
    const grande = Buffer.concat([Buffer.from(fixture('sem-cobranca.xml').replace('</NFe>', '<!-- ')), Buffer.alloc(2 * 1024 * 1024 + 10, 120), Buffer.from(' --></NFe>')]);
    const antes = await contagens();
    const r = await previa(grande);
    expect([400, 413]).toContain(r.statusCode);
    expect(await contagens()).toEqual(antes);
  });

  it('XML malformado, modelo 65, layout 3.10, chave com DV errado, não-.xml → 400', async () => {
    for (const f of ['malformado.xml', 'modelo-65.xml', 'layout-3-10.xml', 'chave-dv-errado.xml']) {
      await sem_efeito(() => previa(fixture(f)), 400);
    }
    await sem_efeito(() => previa(fixture('sem-cobranca.xml'), '', 'owner', T1, 'nota.txt'), 400);
  });

  it('destinatário diferente do CNPJ configurado → 422 (prévia e confirmação)', async () => {
    const xml = fixture('destinatario-errado.xml');
    const e = await sem_efeito(() => previa(xml), 422);
    expect(e.message).toMatch(/não foi emitida para a sua oficina/);
    await sem_efeito(() => confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }]), 422);
  });

  it('sem CNPJ configurado a importação segue, com aviso (outro tenant)', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '7100' });
    const p = json(await previa(xml, '', 'owner', T2)).data;
    expect(p.avisos.join(' | ')).toMatch(/CNPJ da oficina não está configurado/);
  });
});

describe('aceite — importar a nota de 5 itens (D-W24-5..10)', () => {
  const xml = fixture('nota-5-itens.xml');
  const chave = chaveDe(xml);
  let resultado: any;

  it('confirma: estoque, custo, PV (a), produtos criados, fornecedor casado e 3 contas a pagar', async () => {
    const antes = await contagens();
    const r = await confirmar(xml, chave, [
      { nItem: 1, acao: 'VINCULAR', produtoId: pFiltro },
      { nItem: 2, acao: 'VINCULAR', produtoId: pPastilha },
      { nItem: 3, acao: 'VINCULAR', produtoId: pOleo },
      { nItem: 4, acao: 'CRIAR', lucroPadrao: 50 },
      { nItem: 5, acao: 'CRIAR' },
    ]);
    expect(r.statusCode, r.payload).toBe(200);
    resultado = json(r).data;
    expect(resultado).toMatchObject({ fornecedorId, fornecedorCriado: false, produtosCriados: 2 });

    const depois = await contagens();
    expect(depois.importacoes - antes.importacoes).toBe(1);
    expect(depois.produtos - antes.produtos).toBe(2);
    expect(depois.movimentacoes - antes.movimentacoes).toBe(5);
    expect(depois.fornecedores - antes.fornecedores).toBe(0);
    expect(depois.lancamentos - antes.lancamentos).toBe(1);
    expect(depois.titulos - antes.titulos).toBe(3);

    // Saldo e custo conferidos à mão: 5+10, 2+4, 1+6, 0+2, 0+3.
    const f = await buscarProduto(pFiltro);
    expect([f.estoque, f.precoCompra, f.precoVenda]).toEqual(['15', '21.5', '35.83']);
    const pa = await buscarProduto(pPastilha);
    expect([pa.estoque, pa.precoCompra, pa.precoVenda]).toEqual(['6', '60.1', '92.46']);
    const o = await buscarProduto(pOleo);
    expect([o.estoque, o.precoCompra, o.precoVenda]).toEqual(['7', '34.6667', '55']); // sem lucro padrão: PV manual fica
    const novos = await db.produto.findMany({ where: { nome: { in: ['Palheta limpador 24 pol', 'Aditivo radiador 1L'] } }, orderBy: { nome: 'asc' } });
    expect(novos.map((p) => [p.nome, p.codigo, p.estoque.toString(), p.precoCompra.toString(), p.precoVenda.toString(), p.unidade, p.ncm])).toEqual([
      ['Aditivo radiador 1L', null, '3', '13.2933', '18.99', 'LT', '87089990'], // R2/M1: lucro 30% → 13,2933/0,7
      ['Palheta limpador 24 pol', EAN_PALHETA, '2', '48', '96', 'UN', '87089990'], // 48/(1−0,5) = 96
    ]);

    // Movimentações ENTRADA ligadas à importação, com o custo unitário.
    const movs = await db.movimentacaoEstoque.findMany({ where: { importacaoNfeId: resultado.id }, orderBy: { createdAt: 'asc' } });
    expect(movs.map((m) => [m.tipo, m.quantidade.toString(), m.custo!.toString()])).toEqual([
      ['ENTRADA', '10', '21.5'],
      ['ENTRADA', '4', '60.1'],
      ['ENTRADA', '6', '34.6667'],
      ['ENTRADA', '2', '48'],
      ['ENTRADA', '3', '13.2933'],
    ]);

    // Contas a pagar iguais às duplicatas, categoria FORNECEDOR_PECAS, competência = emissão.
    const titulos = await db.tituloPagar.findMany({ where: { importacaoNfeId: resultado.id }, orderBy: { numeroParcela: 'asc' }, include: { lancamento: true } });
    expect(titulos.map((t) => [t.valor.toString(), t.vencimento.toISOString().slice(0, 10), t.dataCompetencia.toISOString().slice(0, 10), t.categoriaId, t.situacao])).toEqual(
      DUPLICATAS_NOTA_5.map((d) => [d.vDup, d.dVenc, '2026-12-05', categoriaPecas, 'ABERTO']),
    );
    expect(titulos[0].lancamento).toMatchObject({ fornecedorId, modo: 'PARCELADO', totalParcelas: 3 });
    expect(titulos[0].lancamento.valor.toString()).toBe('779.28');
    // Registro de auditoria com o XML original.
    const reg = await db.importacaoNfe.findUniqueOrThrow({ where: { chave } });
    expect(reg).toMatchObject({ numero: '1234', serie: '1', fornecedorId, userId: 'teste-owner' });
    expect(reg.valorNf.toString()).toBe('779.28');
    expect(reg.xml).toBe(xml);
    expect(reg.parametros).toMatchObject({ atualizacao: 'CUSTO_E_PRECO', considerarDesconto: false, lancarFinanceiro: true });
  });

  it('grava ProdutoFornecedor (cProd e último preço) e a próxima nota casa pelo código do fornecedor', async () => {
    const v = await db.produtoFornecedor.findMany({ where: { fornecedorId }, orderBy: { codigoFornecedor: 'asc' } });
    expect(v.map((x) => [x.codigoFornecedor, x.precoUltimo!.toString()])).toEqual([
      ['AD-RAD', '13.2933'],
      ['FL-001', '21.5'],
      ['OL-5W30', '34.6667'],
      ['PF-100', '60.1'],
      ['PL-024', '48'],
    ]);
    // Mesmo cProd, outro nome e sem EAN → casa pelo código do fornecedor.
    const xml2 = montarNfe({ itens: [{ ...ITENS_NOTA_5[4], xProd: 'Aditivo p/ radiador (outra descrição)' }], numero: '7200' });
    const p = json(await previa(xml2)).data;
    expect(p.itens[0].casamento.origem).toBe('CODIGO_FORNECEDOR');
  });

  it('reimportar a mesma chave → 409 (prévia e confirmação), sem duplicar estoque nem conta', async () => {
    const antes = await contagens();
    const a = await previa(xml);
    expect(a.statusCode).toBe(409);
    const b = await confirmar(xml, chave, [1, 2, 3, 4, 5].map((n) => ({ nItem: n, acao: 'IGNORAR' as const })));
    expect(b.statusCode).toBe(409);
    expect(await contagens()).toEqual(antes);
  });

  it('lista paginada e detalhe da importação (movimentações e títulos ligados)', async () => {
    const lista = await owner.get(`${BASE}?page=1&pageSize=5`);
    expect(lista.data[0]).toMatchObject({ id: resultado.id, chave, numero: '1234', valorNf: '779.28', movimentacoes: 5, titulos: 3 });
    expect(lista.data[0].fornecedor.id).toBe(fornecedorId);
    expect(lista.meta).toMatchObject({ page: 1, pageSize: 5 });
    expect(JSON.stringify(lista)).not.toContain('<NFe');
    const det = (await owner.get(`${BASE}/${resultado.id}`)).data;
    expect(det.movimentacoes).toHaveLength(5);
    expect(det.titulos.map((t: any) => t.valor)).toEqual(['259.76', '259.76', '259.76']);
    expect(det.xml).toBeUndefined();
  });

  it('CMV: a venda seguinte baixa com o custo NOVO; a saída anterior mantém o custo antigo', async () => {
    // Saída ANTES da importação do produto novo não existe; usa o filtro: a entrada inicial (18) fica como estava.
    const entradas = await db.movimentacaoEstoque.findMany({ where: { produtoId: pFiltro, tipo: 'ENTRADA' }, orderBy: { createdAt: 'asc' } });
    expect(entradas.map((m) => m.custo!.toString())).toEqual(['18', '21.5']);
    const forma = await owner.formaPix();
    const v = await owner.call('/api/v1/balcao/vendas', {});
    await owner.call(`/api/v1/balcao/vendas/${v.id}/itens`, { produtoId: pFiltro, quantidade: 1 });
    await owner.call(`/api/v1/balcao/vendas/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: forma.id, valor: 35.83 }] });
    const saidas = await db.movimentacaoEstoque.findMany({ where: { produtoId: pFiltro, tipo: 'SAIDA' } });
    expect(saidas.map((m) => m.custo!.toString())).toEqual(['21.5']);
  });
});

describe('parâmetros de atualização (b) e (c), ignorar, fornecedor novo, categoria, duplicatas editadas', () => {
  it('(b) só custo: PV fica; (c) nada: custo e PV ficam, mas o estoque e a movimentação entram', async () => {
    const id = await produto({ nome: `Peça b-c ${RUN}`, precoCompra: 10, precoVenda: 20, lucroPadrao: 50 }, 1, 10);
    const item = { ...ITENS_NOTA_5[0], cEAN: undefined, cProd: 'BC-1', xProd: 'Peça b-c', qCom: '2.0000', vUnCom: '15.0000', vProd: '30.00', vFrete: undefined, vIPI: undefined };
    const b = montarNfe({ itens: [item], numero: '7301' });
    expect((await confirmar(b, chaveDe(b), [{ nItem: 1, acao: 'VINCULAR', produtoId: id }], { parametros: { atualizacao: 'SO_CUSTO' } })).statusCode).toBe(200);
    let p = await buscarProduto(id);
    expect([p.estoque, p.precoCompra, p.precoVenda]).toEqual(['3', '15', '20']);
    const c = montarNfe({ itens: [{ ...item, vUnCom: '40.0000', vProd: '80.00' }], numero: '7302' });
    expect((await confirmar(c, chaveDe(c), [{ nItem: 1, acao: 'VINCULAR', produtoId: id }], { parametros: { atualizacao: 'NENHUM' } })).statusCode).toBe(200);
    p = await buscarProduto(id);
    expect([p.estoque, p.precoCompra, p.precoVenda]).toEqual(['5', '15', '20']);
    const m = await db.movimentacaoEstoque.findFirstOrThrow({ where: { produtoId: id, importacaoNfe: { numero: '7302' } } });
    expect(m.custo!.toString()).toBe('40');
  });

  it('item IGNORADO não entra no estoque, mas o valor continua na conta a pagar; fornecedor novo é criado com os dados do XML', async () => {
    const docNovo = cnpj('334455660001');
    const xml = montarNfe({
      numero: '7401',
      cnpjEmitente: docNovo,
      xNomeEmit: 'Distribuidora Fictícia S/A',
      itens: [ITENS_NOTA_5[0], ITENS_NOTA_5[3]],
      duplicatas: [{ nDup: '1', dVenc: '2027-01-10', vDup: '311.00' }],
    });
    const antes = await contagens();
    const r = await confirmar(xml, chaveDe(xml), [
      { nItem: 1, acao: 'IGNORAR' },
      { nItem: 2, acao: 'VINCULAR', produtoId: pOleo },
    ]);
    expect(r.statusCode, r.payload).toBe(200);
    const d = json(r).data;
    expect(d.fornecedorCriado).toBe(true);
    const depois = await contagens();
    expect(depois.movimentacoes - antes.movimentacoes).toBe(1);
    expect(depois.fornecedores - antes.fornecedores).toBe(1);
    expect(depois.titulos - antes.titulos).toBe(1);
    const forn = await db.fornecedor.findUniqueOrThrow({ where: { id: d.fornecedorId } });
    expect(forn).toMatchObject({ nome: 'Distribuidora Fictícia S/A', telefone: '1133334444', documento: fmtCnpj(docNovo) });
    const t = await db.tituloPagar.findFirstOrThrow({ where: { importacaoNfeId: d.id }, include: { lancamento: true } });
    expect(t.valor.toString()).toBe('311');
    expect(t.lancamento.modo).toBe('AVISTA');
  });

  it('duplicatas editadas na tela valem (valor e vencimento) e lancarFinanceiro=false não gera título', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '7501' });
    const r = await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }], {
      duplicatas: [
        { numero: 'A', vencimento: '2027-03-01', valor: '100.00' },
        { numero: 'B', vencimento: '2027-02-01', valor: 115 },
      ],
    });
    expect(r.statusCode, r.payload).toBe(200);
    const ts = await db.tituloPagar.findMany({ where: { importacaoNfeId: json(r).data.id }, orderBy: { numeroParcela: 'asc' } });
    expect(ts.map((t) => [t.valor.toString(), t.vencimento.toISOString().slice(0, 10)])).toEqual([['115', '2027-02-01'], ['100', '2027-03-01']]);

    const xml2 = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '7502' });
    const antes = await contagens();
    const r2 = await confirmar(xml2, chaveDe(xml2), [{ nItem: 1, acao: 'CRIAR' }], { parametros: { lancarFinanceiro: false } });
    expect(r2.statusCode).toBe(200);
    const depois = await contagens();
    expect([depois.titulos - antes.titulos, depois.lancamentos - antes.lancamentos]).toEqual([0, 0]);
  });

  it('sem categoria marcada: 422 até o usuário escolher uma categoria de despesa', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '7601' });
    await db2.configuracao.create({ data: { nomeOficina: 'Oficina 2', cnpj: CNPJ_DESTINATARIO } });
    const cat = await db2.categoriaFinanceira.create({ data: { titulo: 'Despesa livre', tipo: 'DESPESA', natureza: 'VARIAVEL' } });
    const itens = [{ nItem: 1, acao: 'CRIAR' as const }];
    const sem = await confirmar(xml, chaveDe(xml), itens, {}, owner2);
    expect(sem.statusCode).toBe(422);
    expect(await contagens(db2)).toMatchObject({ importacoes: 0, produtos: 0, fornecedores: 0, titulos: 0 });
    const com = await confirmar(xml, chaveDe(xml), itens, { categoriaId: cat.id }, owner2);
    expect(com.statusCode, com.payload).toBe(200);
    const p = json(await previa(montarNfe({ itens: [ITENS_NOTA_5[1]], numero: '7602' }), '', 'owner', T2)).data;
    expect(p.categoriaFornecedor).toBeNull();
    expect(p.avisos.join(' | ')).toMatch(/Nenhuma categoria de despesa está marcada/);
  });

  it('categoria que não é de despesa ou item sem decisão → erro, nada gravado', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0], ITENS_NOTA_5[3]], numero: '7701' });
    const antes = await contagens();
    expect((await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }])).statusCode).toBe(400); // falta o item 2
    expect((await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'VINCULAR' }, { nItem: 2, acao: 'CRIAR' }])).statusCode).toBe(400); // sem produto
    expect((await confirmar(xml, '1'.repeat(44), [{ nItem: 1, acao: 'CRIAR' }, { nItem: 2, acao: 'CRIAR' }])).statusCode).toBe(400); // chave ≠ XML
    expect((await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }, { nItem: 2, acao: 'CRIAR' }], { categoriaId: randomUUID() })).statusCode).toBe(422);
    expect(await contagens()).toEqual(antes);
  });
});

describe('atomicidade e corrida (D-W24-1, D-W24-3)', () => {
  it('falha no meio da confirmação → nada gravado (nem o fornecedor novo, nem o produto já criado)', async () => {
    const xml = montarNfe({
      numero: '8001',
      cnpjEmitente: cnpj('778899000001'),
      itens: [ITENS_NOTA_5[0], ITENS_NOTA_5[3], ITENS_NOTA_5[4]],
    });
    const antes = await contagens();
    const r = await confirmar(xml, chaveDe(xml), [
      { nItem: 1, acao: 'CRIAR' },
      { nItem: 2, acao: 'CRIAR' },
      { nItem: 3, acao: 'VINCULAR', produtoId: randomUUID() }, // não existe → falha DEPOIS de gravar 2 produtos e 2 entradas
    ]);
    expect(r.statusCode, r.payload).toBe(422);
    expect(await contagens()).toEqual(antes);
  });

  it('confirmação concorrente da mesma chave → um 200 e os demais 409, sem duplicar estoque nem conta', async () => {
    const id = await produto({ nome: `Peça corrida ${RUN}`, precoCompra: 5, precoVenda: 9 }, 1, 5);
    const xml = montarNfe({ itens: [{ ...ITENS_NOTA_5[0], cEAN: undefined, cProd: 'RC-1', xProd: 'Peça corrida', qCom: '4.0000', vUnCom: '7.0000', vProd: '28.00', vFrete: undefined, vIPI: undefined }], numero: '8101' });
    const antes = await contagens();
    const rs = await Promise.all([1, 2, 3, 4].map(() => confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'VINCULAR', produtoId: id }])));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]);
    const depois = await contagens();
    expect([depois.importacoes - antes.importacoes, depois.movimentacoes - antes.movimentacoes, depois.titulos - antes.titulos]).toEqual([1, 1, 1]);
    expect((await buscarProduto(id)).estoque).toBe('5'); // 1 + 4, uma vez só
  });
});

describe('permissões e isolamento (D-W24-11)', () => {
  it('recepção e mecânico → 403 em todas as rotas; gerente e dono → ok', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '9001' });
    for (const role of ['receptionist', 'mechanic']) {
      const api = role === 'receptionist' ? recep : mecanico;
      expect((await previa(xml, '', role)).statusCode, `${role} prévia`).toBe(403);
      expect((await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }], {}, api)).statusCode, `${role} confirmar`).toBe(403);
      expect((await api.raw('GET', BASE)).statusCode, `${role} lista`).toBe(403);
      expect((await api.raw('GET', `${BASE}/${randomUUID()}`)).statusCode, `${role} detalhe`).toBe(403);
    }
    expect((await previa(xml, '', 'manager')).statusCode).toBe(200);
    expect((await manager.raw('GET', BASE)).statusCode).toBe(200);
  });

  it('isolamento entre tenants: a mesma chave importa nos dois e cada um só vê as suas importações', async () => {
    const xml = fixture('sem-cobranca.xml');
    const chave = chaveDe(xml);
    const ja = await db2.importacaoNfe.findUnique({ where: { chave } });
    expect(ja).toBeNull();
    expect((await confirmar(xml, chave, [{ nItem: 1, acao: 'CRIAR' }], {}, owner)).statusCode).toBe(200);
    expect((await confirmar(xml, chave, [{ nItem: 1, acao: 'CRIAR' }], { categoriaId: (await db2.categoriaFinanceira.findFirstOrThrow()).id }, owner2)).statusCode).toBe(200);
    const l1 = (await owner.get(BASE)).data.map((x: any) => x.chave);
    const l2 = (await owner2.get(BASE)).data.map((x: any) => x.chave);
    expect(l1).toContain(chave);
    expect(l2).toEqual(expect.arrayContaining([chave]));
    expect(l2.length).toBeLessThan(l1.length);
    const idDe1 = (await owner.get(BASE)).data[0].id;
    expect((await owner2.raw('GET', `${BASE}/${idDe1}`)).statusCode).toBe(404);
  });
});


// ====================================================================== RODADA 2 (QA do W2-4)

describe('R2/B1 — multipart inválido não derruba o processo (400) e a API segue de pé', () => {
  const enviar = (corpo: string | Buffer, tipo = 'multipart/form-data; boundary=x') =>
    app.inject({ method: 'POST', url: `${BASE}/previa`, headers: { authorization: 'Bearer teste:owner:' + T1, 'content-type': tipo }, payload: corpo });
  const parte = (nome: string, conteudo: string) =>
    `--x\r\nContent-Disposition: form-data; name="arquivo"; filename="${nome}"\r\n\r\n${conteudo}`;

  it('corpo truncado (sem boundary final), por HTTP real → 400, /health 200 no mesmo processo e nenhuma exceção não tratada', async () => {
    const antigos = process.listeners('uncaughtException');
    const antigosRej = process.listeners('unhandledRejection');
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');
    const capturados: string[] = [];
    const h = (e: unknown) => void capturados.push(String((e as Error)?.message ?? e));
    process.on('uncaughtException', h);
    process.on('unhandledRejection', h);
    try {
      const endereco = await app.listen({ port: 0, host: '127.0.0.1' });
      const r = await fetch(`${endereco}${BASE}/previa`, {
        method: 'POST',
        headers: { authorization: 'Bearer teste:owner:' + T1, 'content-type': 'multipart/form-data; boundary=x' },
        body: parte('a.xml', '<a>'),
      });
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/envio inválido/i);
      expect((await fetch(`${endereco}/health`)).status).toBe(200);
      await new Promise((ok) => setTimeout(ok, 300));
      expect(capturados).toEqual([]);
    } finally {
      process.off('uncaughtException', h);
      process.off('unhandledRejection', h);
      for (const l of antigos) process.on('uncaughtException', l);
      for (const l of antigosRej) process.on('unhandledRejection', l);
    }
  });

  it('2 arquivos → 400', async () => {
    const r = await enviar(`${parte('a.xml', '<a/>')}\r\n${parte('b.xml', '<b/>')}\r\n--x--\r\n`);
    expect(r.statusCode, r.payload).toBe(400);
    expect(json(r).error.message).toMatch(/um único arquivo/);
  });

  it('3 MB → 400', async () => {
    const r = await enviar(`${parte('a.xml', 'a'.repeat(3_000_000))}\r\n--x--\r\n`);
    expect(r.statusCode, r.payload).toBe(400);
    expect(json(r).error.message).toMatch(/2 MB/);
  });
});

describe('R2/M1 — produto criado sem preço de venda é recusado (422)', () => {
  it('CRIAR sem lucroPadrao (ou 0) → 422 citando o item; nada gravado', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '8101' });
    const antes = await contagens();
    for (const lucro of [undefined, null, 0]) {
      const r = await owner.raw('POST', `${BASE}/confirmar`, {
        chave: chaveDe(xml),
        xmlBase64: Buffer.from(xml).toString('base64'),
        itens: [{ nItem: 1, acao: 'CRIAR', ...(lucro === undefined ? {} : { lucroPadrao: lucro }) }],
      });
      expect(r.statusCode, r.payload).toBe(422);
      expect(json(r).error.message).toMatch(/item 1.*lucro padr/i);
    }
    expect(await contagens()).toEqual(antes);
  });
});

describe('R2/m2 — duplicatas editadas: valor > 0 e vencimento dentro da janela', () => {
  it('valor 0,00 → 400; vencimento < emissão − 1 ano ou > emissão + 10 anos → 400', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '8201' }); // emissão 2026-12-05
    const antes = await contagens();
    for (const dup of [
      { numero: 'A', vencimento: '2027-01-01', valor: '0.00' },
      { numero: 'A', vencimento: '2025-12-04', valor: '10.00' },
      { numero: 'A', vencimento: '2036-12-06', valor: '10.00' },
    ]) {
      const r = await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }], { duplicatas: [dup] });
      expect(r.statusCode, JSON.stringify(dup) + r.payload).toBe(400);
    }
    expect(await contagens()).toEqual(antes);
    const ok = await confirmar(xml, chaveDe(xml), [{ nItem: 1, acao: 'CRIAR' }], { duplicatas: [{ numero: 'A', vencimento: '2036-12-05', valor: '10.00' }] });
    expect(ok.statusCode, ok.payload).toBe(200);
  });
});

describe('R2/m3 — XML em ISO-8859-1 chega à confirmação com o acento certo', () => {
  it('"Óleo câmbio ação" é gravado como produto novo, igual à prévia', async () => {
    const utf = montarNfe({ itens: [{ ...ITENS_NOTA_5[0], xProd: 'Óleo câmbio ação', cProd: 'LAT-1' }], numero: '8301' });
    const latin = Buffer.from(utf.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"'), 'latin1');
    const p = json(await previa(latin)).data;
    expect(p.itens[0].xProd).toBe('Óleo câmbio ação');
    const r = await confirmar(latin, p.chave, [{ nItem: 1, acao: 'CRIAR' }]);
    expect(r.statusCode, r.payload).toBe(200);
    const prod = await db.produto.findFirstOrThrow({ where: { nome: 'Óleo câmbio ação' } });
    expect(prod.nome).toBe('Óleo câmbio ação');
  });
});

describe('R2/nits do parser', () => {
  it('namespace dentro de comentário não vale → 400', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '8401', namespace: null, protocolo: false, cabecalho: '<!-- <NFe xmlns="http://www.portalfiscal.inf.br/nfe"> -->' });
    const r = await previa(xml);
    expect(r.statusCode, r.payload).toBe(400);
    expect(json(r).error.message).toMatch(/namespace/i);
  });

  it('vFrete duplicado no item → 400', async () => {
    const xml = montarNfe({ itens: [ITENS_NOTA_5[0]], numero: '8402' }).replace('<vFrete>10.00</vFrete>', '<vFrete>10.00</vFrete><vFrete>999.00</vFrete>');
    const r = await previa(xml);
    expect(r.statusCode, r.payload).toBe(400);
    expect(json(r).error.message).toMatch(/vFrete|duplicad|repetid/i);
  });
});

// ====================================================================== RODADA 3

async function enderecoHttp() {
  return app.server.listening ? `http://127.0.0.1:${(app.server.address() as { port: number }).port}` : app.listen({ port: 0, host: '127.0.0.1' });
}

describe('R3/mp — autenticação e permissão rodam ANTES do parse do multipart', () => {
  const truncado = "--x\r\nContent-Disposition: form-data; name=\"arquivo\"; filename=\"a.xml\"\r\n\r\n<a>";
  let endereco = '';
  const enviar = (auth?: string) =>
    fetch(`${endereco}${BASE}/previa`, {
      method: 'POST',
      headers: { ...(auth ? { authorization: auth } : {}), 'content-type': 'multipart/form-data; boundary=x' },
      body: truncado,
    });

  it('truncado: sem token → 401; recepção → 403; mecânico → 403; dono → 400; /health 200 sempre', async () => {
    endereco = await enderecoHttp();
    const vivo = async () => expect((await fetch(`${endereco}/health`)).status).toBe(200);
    expect((await enviar()).status).toBe(401);
    await vivo();
    expect((await enviar(`Bearer teste:receptionist:${T1}`)).status).toBe(403);
    await vivo();
    expect((await enviar(`Bearer teste:mechanic:${T1}`)).status).toBe(403);
    await vivo();
    expect((await enviar(`Bearer teste:owner:${T1}`)).status).toBe(400);
    await vivo();
  });

  it('o corpo do não autenticado nem é lido (arquivo de 3 MB sem token → 401, não 400)', async () => {
    const r = await app.inject({
      method: 'POST',
      url: `${BASE}/previa`,
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      payload: `--x\r\nContent-Disposition: form-data; name="arquivo"; filename="a.xml"\r\n\r\n${'a'.repeat(3_000_000)}\r\n--x--\r\n`,
    });
    expect(r.statusCode).toBe(401);
  });
});

describe('R3/B2 — ReDoS no xmlBase64 não trava o event loop', () => {
  it('200 mil espaços + "!" → 400 em < 1 s e um /health concorrente responde', async () => {
    const endereco = await enderecoHttp();
    const t0 = Date.now();
    const [r, h] = await Promise.all([
      fetch(`${endereco}${BASE}/confirmar`, {
        method: 'POST',
        headers: { authorization: `Bearer teste:owner:${T1}`, 'content-type': 'application/json' },
        body: JSON.stringify({ chave: '3'.repeat(44), xmlBase64: ' '.repeat(200_000) + '!', itens: [{ nItem: 1, acao: 'IGNORAR' }] }),
      }),
      fetch(`${endereco}/health`),
    ]);
    expect(r.status).toBe(400);
    expect(h.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
