import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Add, Delete } from '@mui/icons-material';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { LimiteEfetivo, VendaDTO } from '@oficina/shared';

import { ClienteSearch, type ClienteOption } from '../../components/ClienteSearch.js';
import {
  useAdicionarItemVenda,
  useAtualizarItemVenda,
  useAtualizarVenda,
  useCancelarVenda,
  useExcluirVenda,
  useFinalizarVenda,
  useLimitesBalcao,
  useRemoverItemVenda,
  useVenda,
} from '../../hooks/useBalcao.js';
import { useProdutos } from '../../hooks/useEstoque.js';
import { useContas, useFormas } from '../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL, parseValorEntrada, valorParaCampo } from '../../lib/money.js';
import { useCan } from '../../lib/permissions.js';
import type { ProdutoRow } from '../../services/estoque.service.js';
import { SituacaoVendaChip } from './BalcaoListPage.js';

const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const FONTE: Record<NonNullable<LimiteEfetivo>['fonte'], string> = { oficina: 'oficina', usuario: 'usuário', cliente: 'cliente' };
const textoLimite = (l: LimiteEfetivo | undefined) => (l ? `até ${pct.format(l.limite)}% (${FONTE[l.fonte]})` : 'sem limite');

/** "10" / "10,5" (%) → fração 0–1, ou null se inválido. */
function fracaoDoCampo(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (t === '') return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 10000 : null;
}
const campoDaFracao = (v: string | number) => pct.format(Number(v) * 100);

type LinhaPagamento = { formaPagamentoId: string; contaId: string; valor: string; parcelas: string };

function ProdutoBusca(props: { onEscolher: (p: ProdutoRow) => void; disabled?: boolean }) {
  const [texto, setTexto] = useState('');
  const q = useProdutos({ page: 1, pageSize: 20, ...(texto.trim().length >= 2 ? { search: texto.trim() } : {}) });
  return (
    <Autocomplete
      sx={{ minWidth: 320, flex: 1 }}
      options={q.data?.data ?? []}
      loading={q.isLoading}
      disabled={props.disabled}
      inputValue={texto}
      onInputChange={(_e, v) => setTexto(v)}
      value={null}
      getOptionLabel={(p) => `${p.nome}${p.codigo ? ` • ${p.codigo}` : ''} — ${formatBRL(p.precoVenda)} (estoque ${p.estoque})`}
      onChange={(_e, p) => {
        if (p) props.onEscolher(p);
        setTexto('');
      }}
      renderInput={(params) => <TextField {...params} size="small" label="Buscar peça" />}
    />
  );
}

function ItemLinha(props: { venda: VendaDTO; item: VendaDTO['itens'][number]; editavel: boolean; onErro: (m: string | null) => void }) {
  const { item } = props;
  const atualizar = useAtualizarItemVenda(props.venda.id);
  const remover = useRemoverItemVenda(props.venda.id);
  const [qtd, setQtd] = useState(item.quantidade);
  const [desc, setDesc] = useState(campoDaFracao(item.desconto));
  useEffect(() => {
    setQtd(item.quantidade);
    setDesc(campoDaFracao(item.desconto));
  }, [item.quantidade, item.desconto]);

  const salvar = async (data: { quantidade?: number; desconto?: number }) => {
    try {
      props.onErro(null);
      await atualizar.mutateAsync({ itemId: item.id, data });
    } catch (e) {
      props.onErro(apiErrorMessage(e));
      setQtd(item.quantidade);
      setDesc(campoDaFracao(item.desconto));
    }
  };

  return (
    <TableRow data-testid="venda-item">
      <TableCell>{item.descricao}</TableCell>
      <TableCell align="right" sx={{ width: 120 }}>
        {props.editavel ? (
          <TextField
            size="small"
            value={qtd}
            inputProps={{ 'aria-label': 'Quantidade', inputMode: 'decimal' }}
            onChange={(e) => setQtd(e.target.value)}
            onBlur={() => {
              const n = Number(qtd.replace(',', '.'));
              if (Number.isFinite(n) && n > 0 && String(n) !== item.quantidade) void salvar({ quantidade: n });
              else setQtd(item.quantidade);
            }}
          />
        ) : (
          item.quantidade
        )}
      </TableCell>
      <TableCell align="right">{formatBRL(item.precoUnitario)}</TableCell>
      <TableCell align="right" sx={{ width: 120 }}>
        {props.editavel ? (
          <TextField
            size="small"
            value={desc}
            inputProps={{ 'aria-label': 'Desconto (%)', inputMode: 'decimal' }}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => {
              const f = fracaoDoCampo(desc);
              if (f !== null && f !== Number(item.desconto)) void salvar({ desconto: f });
              else setDesc(campoDaFracao(item.desconto));
            }}
          />
        ) : (
          `${campoDaFracao(item.desconto)}%`
        )}
      </TableCell>
      <TableCell align="right">{formatBRL(item.total)}</TableCell>
      <TableCell align="right">
        {props.editavel ? (
          <IconButton aria-label="Remover item" size="small" onClick={() => remover.mutate(item.id)}>
            <Delete fontSize="small" />
          </IconButton>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

export function VendaPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const canWrite = useCan('balcao:write');
  const canCancelar = useCan('balcao:cancelar');
  const canFinanceiro = useCan('financeiro:read');
  const q = useVenda(id);
  const venda = q.data?.data;
  const rascunho = venda?.situacao === 'RASCUNHO';
  const editavel = !!venda && rascunho && canWrite;

  const atualizar = useAtualizarVenda(id);
  const excluir = useExcluirVenda();
  const adicionar = useAdicionarItemVenda(id);
  const finalizar = useFinalizarVenda(id);
  const cancelar = useCancelarVenda(id);
  const limites = useLimitesBalcao(venda?.cliente?.id ?? null, !!venda && editavel);
  const formas = useFormas(canFinanceiro && editavel);
  const contas = useContas(canFinanceiro && editavel);

  const [erro, setErro] = useState<string | null>(null);
  const [qtdNova, setQtdNova] = useState('1');
  const [descontoGeral, setDescontoGeral] = useState('0');
  const [observacoes, setObservacoes] = useState('');
  const [pagamentos, setPagamentos] = useState<LinhaPagamento[]>([]);
  const [cancelarAberto, setCancelarAberto] = useState(false);
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    if (!venda) return;
    setDescontoGeral(campoDaFracao(venda.desconto));
    setObservacoes(venda.observacoes ?? '');
  }, [venda?.id, venda?.desconto, venda?.observacoes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Uma linha de pagamento já com o total; ajustada quando o total muda e só há uma linha.
  useEffect(() => {
    if (!venda || !rascunho) return;
    setPagamentos((atual) =>
      atual.length <= 1
        ? [{ formaPagamentoId: atual[0]?.formaPagamentoId ?? '', contaId: atual[0]?.contaId ?? '', valor: valorParaCampo(venda.total), parcelas: atual[0]?.parcelas ?? '1' }]
        : atual,
    );
  }, [venda?.total, rascunho]); // eslint-disable-line react-hooks/exhaustive-deps

  const somaPagamentos = useMemo(
    () => pagamentos.reduce((s, p) => s + Math.round((parseValorEntrada(p.valor) ?? 0) * 100), 0),
    [pagamentos],
  );

  if (q.isLoading) return <Alert severity="info">Carregando venda...</Alert>;
  if (q.isError || !venda) return <Alert severity="error">{apiErrorMessage(q.error, 'Venda não encontrada.')}</Alert>;

  const totalCentavos = Math.round(Number(venda.total) * 100);
  const semCliente = !venda.cliente;

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setErro(null);
      await fn();
    } catch (e) {
      setErro(apiErrorMessage(e, e instanceof Error ? e.message : undefined));
    }
  };

  const salvarCabecalho = (data: Parameters<typeof atualizar.mutateAsync>[0]) => run(() => atualizar.mutateAsync(data));

  const finalizarVenda = () =>
    run(async () => {
      const linhas = pagamentos.map((p) => ({
        formaPagamentoId: p.formaPagamentoId,
        ...(p.contaId ? { contaId: p.contaId } : {}),
        valor: parseValorEntrada(p.valor) ?? 0,
        parcelas: Number(p.parcelas) || 1,
      }));
      if (linhas.some((l) => !l.formaPagamentoId)) throw new Error('Escolha a forma de pagamento');
      await finalizar.mutateAsync({ pagamentos: linhas });
    }).then(() => undefined);

  const setLinha = (i: number, patch: Partial<LinhaPagamento>) =>
    setPagamentos((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <Box data-testid="venda-page">
      <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} data-testid="venda-numero">
          Venda {venda.numero}
        </Typography>
        <SituacaoVendaChip situacao={venda.situacao} />
        <Box sx={{ flex: 1 }} />
        {editavel ? (
          <Button
            color="error"
            onClick={() =>
              run(async () => {
                await excluir.mutateAsync(venda.id);
                navigate('/balcao');
              })
            }
          >
            Excluir rascunho
          </Button>
        ) : null}
        {venda.situacao === 'FINALIZADA' && canCancelar ? (
          <Button color="error" variant="outlined" onClick={() => setCancelarAberto(true)}>
            Cancelar venda
          </Button>
        ) : null}
      </Stack>

      {erro ? (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="venda-erro">
          {erro}
        </Alert>
      ) : null}
      {venda.situacao === 'CANCELADA' ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Venda cancelada{venda.motivoCancelamento ? `: ${venda.motivoCancelamento}` : ''}. Estoque, títulos e comissão foram estornados.
        </Alert>
      ) : null}

      <Card sx={{ borderRadius: 3, mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'flex-start' }}>
            <Box sx={{ minWidth: 320 }}>
              {editavel ? (
                <ClienteSearch
                  label="Cliente (opcional)"
                  value={venda.cliente as ClienteOption | null}
                  onChange={(c) => void salvarCabecalho({ clienteId: c?.id ?? null })}
                />
              ) : (
                <Typography>Cliente: {venda.cliente?.nome ?? 'Consumidor (sem cliente)'}</Typography>
              )}
            </Box>
            <Stack spacing={0.5}>
              <Typography variant="body2">Responsável: {venda.responsavel?.nome ?? '—'}</Typography>
              {venda.funcionario ? (
                <Typography variant="body2" color="text.secondary">
                  Comissão para {venda.funcionario.nome}
                </Typography>
              ) : (
                <Alert severity="warning" sx={{ py: 0 }} data-testid="venda-sem-comissao">
                  Responsável sem funcionário ligado: esta venda não gera comissão.
                </Alert>
              )}
            </Stack>
            <TextField
              size="small"
              label="Observações"
              value={observacoes}
              disabled={!editavel}
              onChange={(e) => setObservacoes(e.target.value)}
              onBlur={() => {
                if (editavel && observacoes !== (venda.observacoes ?? '')) void salvarCabecalho({ observacoes: observacoes || null });
              }}
              sx={{ flex: 1 }}
            />
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 3, mb: 2 }}>
        <CardContent>
          <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>
            Itens
          </Typography>
          {editavel ? (
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 1 }} alignItems={{ md: 'center' }}>
              <TextField size="small" label="Qtd." value={qtdNova} onChange={(e) => setQtdNova(e.target.value)} sx={{ width: 90 }} />
              <ProdutoBusca
                disabled={adicionar.isPending}
                onEscolher={(p) =>
                  void run(() => adicionar.mutateAsync({ produtoId: p.id, quantidade: Number(qtdNova.replace(',', '.')) || 1, desconto: 0 }))
                }
              />
              <Typography variant="body2" color="text.secondary" data-testid="venda-limite">
                Desconto em peças: {textoLimite(limites.data?.data.pecas)}
              </Typography>
            </Stack>
          ) : null}
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Peça</TableCell>
                <TableCell align="right">Qtd.</TableCell>
                <TableCell align="right">Preço</TableCell>
                <TableCell align="right">Desc. (%)</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {venda.itens.map((item) => (
                <ItemLinha key={item.id} venda={venda} item={item} editavel={editavel} onErro={setErro} />
              ))}
              {venda.itens.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6}>Nenhuma peça adicionada.</TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
          <Stack direction="row" spacing={3} justifyContent="flex-end" alignItems="center" sx={{ mt: 2 }}>
            <Typography>Itens: {formatBRL(venda.totalBruto)}</Typography>
            {editavel ? (
              <TextField
                size="small"
                label="Desconto geral (%)"
                value={descontoGeral}
                onChange={(e) => setDescontoGeral(e.target.value)}
                onBlur={() => {
                  const f = fracaoDoCampo(descontoGeral);
                  if (f !== null && f !== Number(venda.desconto)) void salvarCabecalho({ desconto: f });
                  else setDescontoGeral(campoDaFracao(venda.desconto));
                }}
                sx={{ width: 160 }}
              />
            ) : Number(venda.desconto) > 0 ? (
              <Typography>Desconto geral: {campoDaFracao(venda.desconto)}%</Typography>
            ) : null}
            <Typography variant="h6" fontWeight={900} data-testid="venda-total">
              Total: {formatBRL(venda.total)}
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>
            Pagamento
          </Typography>
          {editavel ? (
            <>
              {semCliente ? (
                <Alert severity="info" sx={{ mb: 1 }}>
                  Sem cliente: só pagamento à vista, com baixa imediata. Para parcelar, informe o cliente.
                </Alert>
              ) : null}
              {pagamentos.map((p, i) => (
                <Stack key={i} direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 1 }}>
                  <TextField
                    select
                    size="small"
                    label="Forma"
                    value={p.formaPagamentoId}
                    onChange={(e) => setLinha(i, { formaPagamentoId: e.target.value })}
                    sx={{ minWidth: 200 }}
                    data-testid="pagamento-forma"
                  >
                    {(formas.data?.data ?? [])
                      .filter((f) => f.ativo)
                      .map((f) => (
                        <MenuItem key={f.id} value={f.id}>
                          {f.nome}
                        </MenuItem>
                      ))}
                  </TextField>
                  <TextField
                    select
                    size="small"
                    label="Conta"
                    value={p.contaId}
                    onChange={(e) => setLinha(i, { contaId: e.target.value })}
                    sx={{ minWidth: 180 }}
                  >
                    <MenuItem value="">Padrão da forma</MenuItem>
                    {(contas.data?.data ?? [])
                      .filter((c) => c.ativo)
                      .map((c) => (
                        <MenuItem key={c.id} value={c.id}>
                          {c.nome}
                        </MenuItem>
                      ))}
                  </TextField>
                  <TextField size="small" label="Valor" value={p.valor} onChange={(e) => setLinha(i, { valor: e.target.value })} sx={{ width: 140 }} />
                  <TextField
                    size="small"
                    label="Parcelas"
                    type="number"
                    value={p.parcelas}
                    disabled={semCliente}
                    onChange={(e) => setLinha(i, { parcelas: e.target.value })}
                    sx={{ width: 100 }}
                  />
                  {pagamentos.length > 1 ? (
                    <IconButton aria-label="Remover pagamento" onClick={() => setPagamentos((ps) => ps.filter((_x, j) => j !== i))}>
                      <Delete fontSize="small" />
                    </IconButton>
                  ) : null}
                </Stack>
              ))}
              <Stack direction="row" spacing={2} alignItems="center">
                <Button
                  startIcon={<Add />}
                  onClick={() =>
                    setPagamentos((ps) => [
                      ...ps,
                      { formaPagamentoId: '', contaId: '', valor: valorParaCampo(Math.max(0, totalCentavos - somaPagamentos) / 100), parcelas: '1' },
                    ])
                  }
                >
                  Outra forma
                </Button>
                <Typography variant="body2" color={somaPagamentos === totalCentavos ? 'success.main' : 'error'} data-testid="pagamento-soma">
                  Pagamentos: {formatBRL(somaPagamentos / 100)} de {formatBRL(venda.total)}
                </Typography>
                <Box sx={{ flex: 1 }} />
                <Button
                  variant="contained"
                  onClick={finalizarVenda}
                  disabled={finalizar.isPending || venda.itens.length === 0 || somaPagamentos !== totalCentavos}
                >
                  Finalizar venda
                </Button>
              </Stack>
            </>
          ) : venda.pagamentos.length ? (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Forma</TableCell>
                  <TableCell align="right">Valor</TableCell>
                  <TableCell align="right">Parcelas</TableCell>
                  <TableCell>Situação</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {venda.pagamentos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.formaPagamento.nome}</TableCell>
                    <TableCell align="right">{formatBRL(p.valor)}</TableCell>
                    <TableCell align="right">{p.parcelas}</TableCell>
                    <TableCell>{p.status === 'ATIVO' ? 'Ativo' : 'Estornado'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography color="text.secondary">Sem pagamento registrado.</Typography>
          )}
        </CardContent>
      </Card>

      <Dialog open={cancelarAberto} onClose={() => setCancelarAberto(false)} fullWidth maxWidth="sm">
        <DialogTitle>Cancelar venda {venda.numero}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            O estoque volta, os títulos em aberto são cancelados e a comissão é removida. Venda com título já baixado em
            contas a receber não pode ser cancelada.
          </Typography>
          <TextField fullWidth label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelarAberto(false)}>Voltar</Button>
          <Button
            color="error"
            variant="contained"
            disabled={cancelar.isPending}
            onClick={() =>
              void run(async () => {
                setCancelarAberto(false);
                await cancelar.mutateAsync(motivo ? { motivo } : {});
              })
            }
          >
            Confirmar cancelamento
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
