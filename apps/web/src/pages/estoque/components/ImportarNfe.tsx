import { CloudUpload } from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Link,
  MenuItem,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';

import type {
  AcaoItemNfe,
  AtualizacaoProdutoNfe,
  ImportacaoNfeResumoDTO,
  ParametrosImportacaoNfe,
  PreviaImportacaoNfeDTO,
  ResultadoImportacaoNfeDTO,
} from '@oficina/shared';
import { useConfirmarNfe, useImportacoesNfe, usePreviaNfe } from '../../../hooks/useImportacaoNfe.js';
import { useProdutos } from '../../../hooks/useEstoque.js';
import { useCategorias } from '../../../hooks/usePagar.js';
import { formatBRL, formatDataCalendario } from '../../../lib/money.js';

function mensagem(err: unknown, fallback: string) {
  const e = err as { response?: { data?: { error?: { message?: unknown } } }; message?: unknown };
  const m = e?.response?.data?.error?.message;
  if (typeof m === 'string' && m) return m;
  return typeof e?.message === 'string' && e.message ? e.message : fallback;
}

const ORIGEM: Record<string, string> = { EAN: 'por EAN', CODIGO_FORNECEDOR: 'pelo código do fornecedor', NOME: 'pelo nome' };

interface DecisaoLinha {
  acao: AcaoItemNfe;
  produtoId: string | null;
  produtoNome: string;
  lucro: string;
}

/** Lucro padrão (%): entre 0 (exclusivo) e 1000, o mesmo teto do servidor. */
const lucroValido = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return n > 0 && n <= 1000;
};
const mensagemLucro = (v: string) =>
  Number(v.replace(',', '.')) > 1000 ? 'O lucro padrão pode ser no máximo 1000%' : 'Informe o lucro padrão (> 0) para calcular o preço de venda';

function BuscaProduto(props: { valor: string; onEscolher: (id: string | null, nome: string) => void; testId: string }) {
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setBusca(texto), 250);
    return () => clearTimeout(t);
  }, [texto]);
  const { data } = useProdutos({ page: 1, pageSize: 20, search: busca || undefined });
  const opcoes = data?.data ?? [];
  return (
    <Autocomplete
      size="small"
      sx={{ minWidth: 240 }}
      options={opcoes}
      filterOptions={(o) => o}
      getOptionLabel={(p) => `${p.nome}${p.codigo ? ` (${p.codigo})` : ''}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      inputValue={texto}
      onInputChange={(_, v, reason) => {
        if (reason !== 'reset') setTexto(v);
      }}
      onChange={(_, p) => {
        props.onEscolher(p?.id ?? null, p?.nome ?? '');
        if (p) setTexto(p.nome);
      }}
      renderInput={(params) => <TextField {...params} label="Produto" placeholder="Buscar produto" inputProps={{ ...params.inputProps, 'data-testid': props.testId }} />}
    />
  );
}

export function ImportarNfe(props: { onVerMovimentacoes?: () => void }) {
  const podeSelecionar = useRef<HTMLInputElement | null>(null);
  // R3/m4b: versão da leitura. Trocar arquivo/parâmetro invalida a leitura em andamento: resposta de versão velha é descartada.
  const versaoLeitura = useRef(0);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [xml, setXml] = useState('');
  const [parametros, setParametrosBruto] = useState<ParametrosImportacaoNfe>({
    considerarDesconto: false,
    atualizacao: 'CUSTO_E_PRECO',
    lancarFinanceiro: true,
    casamentoPadrao: 'CRIAR',
  });
  const [previa, setPrevia] = useState<PreviaImportacaoNfeDTO | null>(null);
  const [decisoes, setDecisoes] = useState<Record<number, DecisaoLinha>>({});
  const [duplicatas, setDuplicatas] = useState<Array<{ numero: string; vencimento: string; valor: string }>>([]);
  const [categoriaId, setCategoriaId] = useState('');
  const [resultado, setResultado] = useState<ResultadoImportacaoNfeDTO | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pagina, setPagina] = useState({ page: 0, pageSize: 10 });

  // R2/m4: a prévia foi calculada com os parâmetros de antes; mudar qualquer um exige gerar de novo.
  const setParametros = (p: ParametrosImportacaoNfe) => {
    versaoLeitura.current += 1;
    setParametrosBruto(p);
    setPrevia(null);
    setResultado(null);
    setErro(null);
  };

  const lerPrevia = usePreviaNfe();
  const confirmar = useConfirmarNfe();
  const categorias = useCategorias(true);
  const lista = useImportacoesNfe({ page: pagina.page + 1, pageSize: pagina.pageSize });

  const categoriasDespesa = (categorias.data?.data ?? []).filter((c) => c.tipo === 'DESPESA' && c.ativa);

  async function ler() {
    if (!arquivo) return;
    const versao = ++versaoLeitura.current;
    setErro(null);
    setResultado(null);
    try {
      // Os mesmos bytes vão na confirmação (base64): o servidor lê com o mesmo encoding da prévia (ISO-8859-1 incluso).
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let binario = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const texto = btoa(binario);
      const p = await lerPrevia.mutateAsync({ arquivo, parametros });
      if (versao !== versaoLeitura.current) return;
      setXml(texto);
      setPrevia(p);
      setDecisoes(
        Object.fromEntries(
          p.itens.map((i) => [
            i.nItem,
            { acao: i.acaoProposta, produtoId: i.casamento?.produto.id ?? null, produtoNome: i.casamento?.produto.nome ?? '', lucro: '' } satisfies DecisaoLinha,
          ]),
        ),
      );
      setDuplicatas(p.duplicatas.map((d) => ({ ...d })));
      setCategoriaId(p.categoriaFornecedor?.id ?? '');
    } catch (e) {
      if (versao !== versaoLeitura.current) return;
      setPrevia(null);
      setErro(mensagem(e, 'Não foi possível ler a nota.'));
    }
  }

  const itemInvalido = useMemo(
    () => !!previa && previa.itens.some((i) => decisoes[i.nItem]?.acao === 'VINCULAR' && !decisoes[i.nItem]?.produtoId),
    [previa, decisoes],
  );
  const lucroInvalido = useMemo(
    () => !!previa && previa.itens.some((i) => decisoes[i.nItem]?.acao === 'CRIAR' && !lucroValido(decisoes[i.nItem]?.lucro ?? '')),
    [previa, decisoes],
  );
  const numeroDup = (v: string) => Number(v.replace(',', '.'));
  const duplicataInvalida =
    !!previa && parametros.lancarFinanceiro && duplicatas.some((d) => d.valor.trim() === '' || !(numeroDup(d.valor) > 0) || !d.vencimento);
  const saldoRestante = () => {
    if (!previa) return '';
    const soma = duplicatas.reduce((a, d) => a + Math.round((numeroDup(d.valor) || 0) * 100), 0);
    const resta = Math.round(Number(previa.valorNF) * 100) - soma;
    return resta > 0 ? (resta / 100).toFixed(2) : '';
  };
  const semCategoria = !!previa && parametros.lancarFinanceiro && !categoriaId;

  async function gravar() {
    if (!previa) return;
    setErro(null);
    try {
      const r = await confirmar.mutateAsync({
        chave: previa.chave,
        xmlBase64: xml,
        parametros,
        categoriaId: categoriaId || undefined,
        duplicatas: parametros.lancarFinanceiro ? duplicatas.map((d) => ({ numero: d.numero, vencimento: d.vencimento, valor: d.valor.replace(',', '.') })) : undefined,
        itens: previa.itens.map((i) => {
          const d = decisoes[i.nItem]!;
          return {
            nItem: i.nItem,
            acao: d.acao,
            ...(d.acao === 'VINCULAR' ? { produtoId: d.produtoId ?? undefined } : {}),
            ...(d.acao === 'CRIAR' && d.lucro !== '' ? { lucroPadrao: Number(d.lucro.replace(',', '.')) } : {}),
          };
        }),
      });
      setResultado(r);
      setPrevia(null);
      setArquivo(null);
      setXml('');
    } catch (e) {
      setErro(mensagem(e, 'Não foi possível importar a nota.'));
    }
  }

  const colunas = useMemo<GridColDef<ImportacaoNfeResumoDTO>[]>(
    () => [
      { field: 'emissao', headerName: 'Emissão', width: 120, valueFormatter: (v: string) => formatDataCalendario(v) },
      { field: 'numero', headerName: 'Nota', width: 110, valueGetter: (_v, r) => `${r.numero}/${r.serie}` },
      { field: 'fornecedor', headerName: 'Fornecedor', flex: 1, minWidth: 200, valueGetter: (_v, r) => r.fornecedor.nome },
      { field: 'valorNf', headerName: 'Valor', width: 130, valueFormatter: (v: string) => formatBRL(v) },
      { field: 'movimentacoes', headerName: 'Entradas', width: 100 },
      { field: 'titulos', headerName: 'Contas a pagar', width: 130 },
      { field: 'createdAt', headerName: 'Importada em', width: 180, valueFormatter: (v: string) => new Date(v).toLocaleString('pt-BR') },
    ],
    [],
  );

  return (
    <Stack spacing={3}>
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" fontWeight={800} gutterBottom>
            Importar NF-e de compra
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Envie o XML da nota (até 2 MB). Primeiro você confere a prévia; nada é gravado até confirmar.
          </Typography>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} flexWrap="wrap" useFlexGap>
            <input
              ref={podeSelecionar}
              type="file"
              accept=".xml,text/xml,application/xml"
              data-testid="nfe-arquivo"
              style={{ display: 'none' }}
              onChange={(e) => {
                versaoLeitura.current += 1;
                setArquivo(e.target.files?.[0] ?? null);
                setPrevia(null);
                setResultado(null);
              }}
            />
            <Button startIcon={<CloudUpload />} variant="outlined" disabled={lerPrevia.isPending} onClick={() => podeSelecionar.current?.click()}>
              Escolher XML
            </Button>
            <Typography variant="body2" data-testid="nfe-nome-arquivo">
              {arquivo ? arquivo.name : 'Nenhum arquivo'}
            </Typography>
            <TextField select size="small" label="Quando não casar" value={parametros.casamentoPadrao} disabled={lerPrevia.isPending} sx={{ minWidth: 180 }}
              onChange={(e) => setParametros({ ...parametros, casamentoPadrao: e.target.value as 'CRIAR' | 'IGNORAR' })}>
              <MenuItem value="CRIAR">Criar produto novo</MenuItem>
              <MenuItem value="IGNORAR">Ignorar o item</MenuItem>
            </TextField>
            <TextField select size="small" label="Produtos existentes" value={parametros.atualizacao} disabled={lerPrevia.isPending} sx={{ minWidth: 260 }}
              onChange={(e) => setParametros({ ...parametros, atualizacao: e.target.value as AtualizacaoProdutoNfe })}>
              <MenuItem value="CUSTO_E_PRECO">Atualizar custo e recalcular o preço</MenuItem>
              <MenuItem value="SO_CUSTO">Atualizar só o custo</MenuItem>
              <MenuItem value="NENHUM">Não alterar custo nem preço</MenuItem>
            </TextField>
            <FormControlLabel
              control={<Switch checked={parametros.considerarDesconto} disabled={lerPrevia.isPending} onChange={(e) => setParametros({ ...parametros, considerarDesconto: e.target.checked })} />}
              label="Considerar desconto no custo"
            />
            <FormControlLabel
              control={<Switch checked={parametros.lancarFinanceiro} disabled={lerPrevia.isPending} onChange={(e) => setParametros({ ...parametros, lancarFinanceiro: e.target.checked })} />}
              label="Lançar no financeiro"
            />
            <Button variant="contained" disabled={!arquivo || lerPrevia.isPending} onClick={() => void ler()}>
              Ler nota
            </Button>
          </Stack>
          {erro ? (
            <Alert severity="error" sx={{ mt: 2 }} data-testid="nfe-erro">
              {erro}
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {resultado ? (
        <Alert severity="success" data-testid="nfe-resultado">
          <Typography fontWeight={700}>Nota importada.</Typography>
          <Typography variant="body2">
            {resultado.movimentacoes.length} entrada(s) no estoque, {resultado.produtosCriados} produto(s) criado(s), {resultado.titulos.length} conta(s) a pagar
            {resultado.fornecedorCriado ? ', fornecedor novo cadastrado' : ''}.
          </Typography>
          <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
            <Link component="button" type="button" onClick={() => props.onVerMovimentacoes?.()}>
              Ver movimentações do estoque
            </Link>
            {resultado.titulos.length > 0 ? (
              <Link component={RouterLink} to="/financeiro/contas-pagar">
                Ver contas a pagar
              </Link>
            ) : null}
          </Stack>
        </Alert>
      ) : null}

      {previa ? (
        <Card variant="outlined" data-testid="nfe-previa">
          <CardContent>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
              <Box sx={{ flex: 1 }}>
                <Typography variant="h6" fontWeight={800}>
                  Nota {previa.numero}/{previa.serie} · {formatDataCalendario(previa.emissao)} · {formatBRL(previa.valorNF)}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                  Chave {previa.chave}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography>{previa.fornecedor.nome}</Typography>
                <Chip size="small" color={previa.fornecedor.existente ? 'default' : 'warning'} label={previa.fornecedor.existente ? 'Fornecedor existente' : 'Fornecedor novo'} data-testid="nfe-fornecedor-chip" />
              </Stack>
            </Stack>

            {previa.avisos.map((a) => (
              <Alert key={a} severity="warning" sx={{ mb: 1 }}>
                {a}
              </Alert>
            ))}

            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" data-testid="nfe-itens">
                <TableHead>
                  <TableRow>
                    <TableCell>#</TableCell>
                    <TableCell>Item da nota</TableCell>
                    <TableCell align="right">Qtd</TableCell>
                    <TableCell align="right">Custo unit.</TableCell>
                    <TableCell>Ação</TableCell>
                    <TableCell>Produto / lucro</TableCell>
                    <TableCell>Custo e preço (atual → novo)</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {previa.itens.map((i) => {
                    const d = decisoes[i.nItem]!;
                    const atual = i.casamento?.produto;
                    const mudaDoMesmo = d.produtoId === atual?.id;
                    return (
                      <TableRow key={i.nItem} data-testid={`nfe-item-${i.nItem}`}>
                        <TableCell>{i.nItem}</TableCell>
                        <TableCell>
                          <Typography variant="body2">{i.xProd}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {i.cProd}
                            {i.ean ? ` · EAN ${i.ean}` : ''}
                          </Typography>
                          {i.casamento ? (
                            <Chip size="small" sx={{ ml: 1 }} color="success" label={`casou ${ORIGEM[i.casamento.origem]}`} />
                          ) : (
                            <Chip size="small" sx={{ ml: 1 }} label="sem produto" />
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {i.quantidade} {i.unidade}
                        </TableCell>
                        <TableCell align="right">{formatBRL(i.custoUnitario)}</TableCell>
                        <TableCell>
                          <TextField
                            select
                            size="small"
                            value={d.acao}
                            sx={{ minWidth: 130 }}
                            inputProps={{ 'data-testid': `nfe-acao-${i.nItem}` }}
                            onChange={(e) => setDecisoes({ ...decisoes, [i.nItem]: { ...d, acao: e.target.value as AcaoItemNfe } })}
                          >
                            <MenuItem value="VINCULAR">Vincular</MenuItem>
                            <MenuItem value="CRIAR">Criar produto</MenuItem>
                            <MenuItem value="IGNORAR">Ignorar</MenuItem>
                          </TextField>
                        </TableCell>
                        <TableCell>
                          {d.acao === 'VINCULAR' ? (
                            <Stack spacing={0.5}>
                              {d.produtoId ? <Typography variant="body2">{d.produtoNome}</Typography> : null}
                              <BuscaProduto
                                valor={d.produtoId ?? ''}
                                testId={`nfe-busca-${i.nItem}`}
                                onEscolher={(id, nome) => setDecisoes({ ...decisoes, [i.nItem]: { ...d, produtoId: id, produtoNome: nome } })}
                              />
                            </Stack>
                          ) : d.acao === 'CRIAR' ? (
                            <TextField
                              size="small"
                              label="Lucro padrão (%)"
                              value={d.lucro}
                              sx={{ maxWidth: 160 }}
                              required
                              error={!lucroValido(d.lucro)}
                              inputProps={{ max: 1000 }}
                              helperText={
                                !lucroValido(d.lucro)
                                  ? mensagemLucro(d.lucro)
                                  : i.codigoProposto
                                    ? `código ${i.codigoProposto}`
                                    : 'sem código'
                              }
                              onChange={(e) => setDecisoes({ ...decisoes, [i.nItem]: { ...d, lucro: e.target.value } })}
                            />
                          ) : (
                            <Typography variant="caption" color="text.secondary">
                              não entra no estoque
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          {d.acao === 'VINCULAR' && parametros.atualizacao !== 'NENHUM' ? (
                            <Typography variant="body2" data-testid={`nfe-novo-${i.nItem}`}>
                              {mudaDoMesmo && atual ? (
                                <>
                                  Custo {formatBRL(atual.precoCompra)} → {formatBRL(i.novoCusto)}
                                  <br />
                                  Preço {formatBRL(atual.precoVenda)} → {i.novoPrecoVenda ? formatBRL(i.novoPrecoVenda) : 'não muda'}
                                </>
                              ) : (
                                <>Custo → {formatBRL(i.custoUnitario)}; preço recalculado pela regra do produto</>
                              )}
                            </Typography>
                          ) : d.acao === 'CRIAR' ? (
                            <Typography variant="body2">Novo produto com custo {formatBRL(i.custoUnitario)}</Typography>
                          ) : (
                            <Typography variant="body2" color="text.secondary">
                              —
                            </Typography>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
            <Typography variant="body2" sx={{ mt: 1 }}>
              Soma das entradas: <b>{formatBRL(previa.somaItens)}</b>
            </Typography>

            {parametros.lancarFinanceiro ? (
              <Box sx={{ mt: 3 }} data-testid="nfe-duplicatas">
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  Contas a pagar
                  {previa.duplicatasSinteticas ? ' (nota sem duplicatas: título à vista)' : ''}
                </Typography>
                <Stack spacing={1}>
                  {duplicatas.map((d, idx) => (
                    <Stack key={idx} direction="row" spacing={1} alignItems="center">
                      <TextField size="small" label="Nº" value={d.numero} sx={{ width: 90 }}
                        onChange={(e) => setDuplicatas(duplicatas.map((x, j) => (j === idx ? { ...x, numero: e.target.value } : x)))} />
                      <TextField size="small" type="date" label="Vencimento" value={d.vencimento} InputLabelProps={{ shrink: true }}
                        inputProps={{ 'data-testid': `nfe-dup-venc-${idx}` }}
                        onChange={(e) => setDuplicatas(duplicatas.map((x, j) => (j === idx ? { ...x, vencimento: e.target.value } : x)))} />
                      <TextField size="small" label="Valor (R$)" value={d.valor} sx={{ width: 140 }} required
                        error={d.valor.trim() === '' || !(numeroDup(d.valor) > 0)}
                        inputProps={{ 'data-testid': `nfe-dup-valor-${idx}` }}
                        onChange={(e) => setDuplicatas(duplicatas.map((x, j) => (j === idx ? { ...x, valor: e.target.value } : x)))} />
                      <Button size="small" disabled={duplicatas.length === 1} onClick={() => setDuplicatas(duplicatas.filter((_, j) => j !== idx))}>
                        Remover
                      </Button>
                    </Stack>
                  ))}
                  <Box>
                    <Button size="small" onClick={() => setDuplicatas([...duplicatas, { numero: String(duplicatas.length + 1).padStart(3, '0'), vencimento: previa.emissao, valor: saldoRestante() }])}>
                      Adicionar duplicata
                    </Button>
                  </Box>
                </Stack>
                <TextField
                  select
                  size="small"
                  label="Categoria da despesa"
                  value={categoriaId}
                  sx={{ mt: 2, minWidth: 280 }}
                  error={!categoriaId}
                  helperText={!categoriaId ? 'Escolha a categoria (nenhuma está marcada como "Fornecedor / compra de peças")' : undefined}
                  inputProps={{ 'data-testid': 'nfe-categoria' }}
                  onChange={(e) => setCategoriaId(e.target.value)}
                >
                  {categoriasDespesa.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.titulo}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
            ) : null}

            <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
              <Button variant="contained" data-testid="nfe-confirmar" disabled={confirmar.isPending || itemInvalido || semCategoria || lucroInvalido || duplicataInvalida} onClick={() => void gravar()}>
                Confirmar importação
              </Button>
              <Button onClick={() => setPrevia(null)}>Cancelar</Button>
              {itemInvalido ? <Typography color="error" variant="body2" sx={{ alignSelf: 'center' }}>Escolha o produto dos itens a vincular.</Typography> : null}
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      <Box>
        <Typography variant="h6" fontWeight={800} gutterBottom>
          Importações anteriores
        </Typography>
        <Box sx={{ height: 420, width: '100%' }} data-testid="nfe-lista">
          <DataGrid
            rows={lista.data?.data ?? []}
            columns={colunas}
            loading={lista.isLoading}
            rowCount={lista.data?.meta.total ?? 0}
            paginationMode="server"
            paginationModel={pagina}
            onPaginationModelChange={setPagina}
            pageSizeOptions={[10, 20, 50]}
            disableRowSelectionOnClick
            slots={{ noRowsOverlay: () => <Box sx={{ p: 3 }}><Alert severity="info">Nenhuma nota importada ainda.</Alert></Box> }}
          />
        </Box>
      </Box>
    </Stack>
  );
}
