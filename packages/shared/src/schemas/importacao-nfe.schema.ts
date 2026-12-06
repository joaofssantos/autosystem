import { z } from 'zod';

// W2-4 — importação do XML da NF-e de compra. A prévia lê e propõe (nada é gravado); a confirmação regrava tudo
// numa transação só. O servidor SEMPRE refaz as contas a partir do XML: os números da prévia são só para a tela.

export const TAMANHO_MAXIMO_XML_NFE = 2 * 1024 * 1024;

export const AtualizacaoProdutoNfeSchema = z.enum(['CUSTO_E_PRECO', 'SO_CUSTO', 'NENHUM']);
export type AtualizacaoProdutoNfe = z.infer<typeof AtualizacaoProdutoNfeSchema>;

export const AcaoItemNfeSchema = z.enum(['VINCULAR', 'CRIAR', 'IGNORAR']);
export type AcaoItemNfe = z.infer<typeof AcaoItemNfeSchema>;

const booleano = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

export const ParametrosImportacaoNfeSchema = z.object({
  /** Abater o vDesc do item no custo (padrão desligado). */
  considerarDesconto: booleano.default(false),
  /** (a) custo e PV pela regra; (b) só custo; (c) nada. Vale para produtos já existentes. */
  atualizacao: AtualizacaoProdutoNfeSchema.default('CUSTO_E_PRECO'),
  /** Lançar as duplicatas em contas a pagar. */
  lancarFinanceiro: booleano.default(true),
  /** O que propor para o item que não casou com nenhum produto. */
  casamentoPadrao: z.enum(['CRIAR', 'IGNORAR']).default('CRIAR'),
});
export type ParametrosImportacaoNfe = z.infer<typeof ParametrosImportacaoNfeSchema>;

const dinheiro = z.union([z.string().regex(/^\d{1,13}(\.\d{1,2})?$/), z.number().positive().max(9_999_999_999_999)]);

export const DuplicataNfeInputSchema = z.object({
  numero: z.string().trim().min(1).max(30),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  valor: dinheiro,
});

export const DecisaoItemNfeSchema = z.object({
  nItem: z.number().int().positive(),
  acao: AcaoItemNfeSchema,
  /** Obrigatório em VINCULAR. */
  produtoId: z.string().uuid().optional(),
  /** Só em CRIAR. */
  categoria: z.enum(['PECA', 'FLUIDO', 'FILTRO', 'FERRAMENTA', 'CONSUMIVEL', 'OUTROS']).optional(),
  /** Só em CRIAR: lucro padrão (%) para calcular o PV do produto novo pela regra da oficina (W1-12). Obrigatório (> 0): sem ele o produto novo ficaria com PV 0. */
  lucroPadrao: z.number().min(0).max(1000).nullable().optional(),
});
export type DecisaoItemNfe = z.infer<typeof DecisaoItemNfeSchema>;

/** Base64 (com quebras de linha toleradas). Sem regex com backtracking: `\s+` removido em passada única + classe simples ancorada (tempo linear). */
function base64Valido(s: string): boolean {
  const limpo = s.replace(/\s+/g, '');
  return limpo.length >= 4 && /^[A-Za-z0-9+/]*={0,2}$/.test(limpo);
}

export const ConfirmarImportacaoNfeSchema = z.object({
  chave: z.string().regex(/^\d{44}$/),
  /** O XML original (os MESMOS bytes que subiram na prévia), em base64: o servidor aplica a mesma leitura e encoding da prévia. */
  xmlBase64: z
    .string()
    .min(4)
    .max(Math.ceil((TAMANHO_MAXIMO_XML_NFE * 4) / 3) + 8)
    .refine(base64Valido, 'xmlBase64 inválido'),
  parametros: ParametrosImportacaoNfeSchema.default({}),
  itens: z.array(DecisaoItemNfeSchema).min(1).max(990),
  /** Duplicatas ajustadas na tela; ausente = as do XML (ou 1 à vista no vencimento da emissão). */
  duplicatas: z.array(DuplicataNfeInputSchema).min(1).max(120).optional(),
  /** Categoria de despesa; ausente = a marcada como FORNECEDOR_PECAS. */
  categoriaId: z.string().uuid().optional(),
});
export type ConfirmarImportacaoNfeInput = z.input<typeof ConfirmarImportacaoNfeSchema>;

export const ListarImportacoesNfeQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

// ---------- respostas ----------

export interface ProdutoCasadoNfeDTO {
  id: string;
  nome: string;
  codigo: string | null;
  unidade: string;
  precoCompra: string;
  precoVenda: string;
  lucroPadrao: string | null;
}

export type OrigemCasamentoNfe = 'EAN' | 'CODIGO_FORNECEDOR' | 'NOME';

export interface ItemPreviaNfeDTO {
  nItem: number;
  cProd: string;
  ean: string | null;
  xProd: string;
  ncm: string | null;
  unidade: string;
  quantidade: string;
  /** Total de entrada do item (soma exata dos componentes do custo). */
  custoTotal: string;
  /** Custo unitário de aquisição, 4 casas. */
  custoUnitario: string;
  casamento: { origem: OrigemCasamentoNfe; produto: ProdutoCasadoNfeDTO } | null;
  acaoProposta: AcaoItemNfe;
  /** Para VINCULAR: custo e PV depois da importação (nulos quando não mudam). */
  novoCusto: string | null;
  novoPrecoVenda: string | null;
  /** Para CRIAR: o código que o produto novo receberia (EAN válido e livre) ou null. */
  codigoProposto: string | null;
}

export interface DuplicataPreviaNfeDTO {
  numero: string;
  vencimento: string;
  valor: string;
}

export interface PreviaImportacaoNfeDTO {
  chave: string;
  numero: string;
  serie: string;
  emissao: string;
  valorNF: string;
  fornecedor: { id: string | null; documento: string; nome: string; existente: boolean };
  itens: ItemPreviaNfeDTO[];
  duplicatas: DuplicataPreviaNfeDTO[];
  /** Não havia cobr/dup: 1 título à vista, vencimento = emissão (editável). */
  duplicatasSinteticas: boolean;
  somaItens: string;
  somaDuplicatas: string;
  categoriaFornecedor: { id: string; titulo: string } | null;
  avisos: string[];
  parametros: ParametrosImportacaoNfe;
}

export interface ResultadoImportacaoNfeDTO {
  id: string;
  chave: string;
  fornecedorId: string;
  fornecedorCriado: boolean;
  movimentacoes: Array<{ id: string; produtoId: string; produtoNome: string; quantidade: string; custo: string }>;
  titulos: Array<{ id: string; numeroParcela: number; vencimento: string; valor: string }>;
  produtosCriados: number;
}

export interface ImportacaoNfeResumoDTO {
  id: string;
  chave: string;
  numero: string;
  serie: string;
  emissao: string;
  fornecedor: { id: string; nome: string };
  valorNf: string;
  createdAt: string;
  userId: string;
  movimentacoes: number;
  titulos: number;
}
