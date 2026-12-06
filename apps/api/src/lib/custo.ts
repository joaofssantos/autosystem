import type { FastifyInstance } from 'fastify';

import { hasPermission } from '@oficina/shared';

import { ForbiddenError } from './errors.js';

/**
 * W2-9 / D-W29-1 — custo e margem só para quem tem `custo:ver` (dono e gerente). Para os demais papéis
 * a API REMOVE os campos da resposta (a tela só esconde o que a API já não manda).
 *
 * Inventário dos campos de custo que existem nas respostas:
 *  - Produto: `precoCompra` (custo) e `lucroPadrao` (lucro/margem sugerido da precificação, W1-12);
 *  - MovimentacaoEstoque: `custo` (também dentro de `movimentacoes` do produto);
 *  - ProdutoFornecedor: `precoUltimo` (último preço pago ao fornecedor);
 *  - Pedido de compra: `total` e `precoUnitario` dos itens (é o que a oficina PAGA) — só nas rotas de pedidos;
 *  - Relatórios (DRE/financeiro/exportação): `custoMercadorias`, `lucroBruto`, `margemPercent`.
 * `precoUnitario` de item de OS/venda é preço de VENDA e fica.
 */
export const CAMPOS_DE_CUSTO: ReadonlySet<string> = new Set([
  'precoCompra',
  'lucroPadrao',
  'custo',
  'precoUltimo',
  'custoMercadorias',
  'lucroBruto',
  'margemPercent',
]);

/** Campos que só são custo dentro de pedido de compra (nas outras rotas são preço de venda/total de venda). */
const CAMPOS_DO_PEDIDO: ReadonlySet<string> = new Set(['total', 'precoUnitario']);

export const CAMPOS_DE_CUSTO_NA_ESCRITA = ['precoCompra', 'lucroPadrao', 'custo'] as const;

const ehObjetoSimples = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/** Copia o valor sem as chaves em `proibidas` (Decimal, Date etc. passam intactos). */
export function removerCampos(valor: unknown, proibidas: ReadonlySet<string>): unknown {
  if (Array.isArray(valor)) return valor.map((v) => removerCampos(v, proibidas));
  if (!ehObjetoSimples(valor)) return valor;
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor)) {
    if (!proibidas.has(k)) saida[k] = removerCampos(v, proibidas);
  }
  return saida;
}

/** Quem grava custo sem `custo:ver` recebe 403 (hoje só dono/gerente gravam estoque; é a rede de segurança). */
export function assegurarGravarCusto(role: Parameters<typeof hasPermission>[0], body: unknown) {
  if (hasPermission(role, 'custo:ver') || !ehObjetoSimples(body)) return;
  if (CAMPOS_DE_CUSTO_NA_ESCRITA.some((c) => c in body)) {
    throw new ForbiddenError('Sem permissão para informar custo');
  }
}

/** Hook global: toda resposta JSON de quem não tem `custo:ver` sai sem os campos de custo. */
export function registrarRemocaoDeCusto(app: FastifyInstance) {
  app.addHook('preSerialization', async (req, _reply, payload) => {
    const role = req.user?.role;
    if (!role || hasPermission(role, 'custo:ver')) return payload;
    const emPedidos = (req.routeOptions?.url ?? '').startsWith('/api/v1/estoque/pedidos');
    const proibidas = emPedidos ? new Set([...CAMPOS_DE_CUSTO, ...CAMPOS_DO_PEDIDO]) : CAMPOS_DE_CUSTO;
    return removerCampos(payload, proibidas);
  });
}
