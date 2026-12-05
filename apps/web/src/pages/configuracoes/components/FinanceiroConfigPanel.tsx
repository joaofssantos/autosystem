import { Add, Delete, Edit } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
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
import { useEffect, useState } from 'react';
import { useAtualizarConfig, useConfiguracao } from '../../../hooks/useConfiguracao.js';
import {
  TIPOS_CONTA_FINANCEIRA,
  TIPOS_FORMA_PAGAMENTO,
  type ContaFinanceiraDTO,
  type FormaPagamentoDTO,
  type FormaPagamentoInput,
} from '@oficina/shared';

import { CategoriasSection } from './CategoriasSection.js';
import { ConfirmDialog } from '../../../components/ConfirmDialog.js';
import {
  useAtualizarConta,
  useAtualizarForma,
  useContas,
  useCriarConta,
  useCriarForma,
  useFormas,
  useRemoverConta,
  useRemoverForma,
} from '../../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL } from '../../../lib/money.js';
import { useCan } from '../../../lib/permissions.js';

const TIPO_FORMA_LABEL: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'PIX',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  BOLETO: 'Boleto',
  TRANSFERENCIA: 'Transferência',
  OUTRO: 'Outro',
};
const TIPO_CONTA_LABEL: Record<string, string> = { CAIXA: 'Caixa', BANCO: 'Banco' };

/** "3,5" → 0.035 (fração). Arredonda para 4 casas, que é o que o contrato guarda. */
function pctParaFracao(txt: string): number | null {
  const t = txt.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t) * 100) / 10000;
  return n >= 0 && n <= 1 ? n : null;
}
function fracaoParaPct(f: string): string {
  return String(Math.round(Number(f) * 10000) / 100).replace('.', ',');
}
function inteiro(txt: string): number | null {
  return /^\d+$/.test(txt.trim()) ? Number(txt) : null;
}

// ---------------- Formas de pagamento ----------------

function FormaDialog(props: { open: boolean; forma: FormaPagamentoDTO | null; contas: ContaFinanceiraDTO[]; onClose: () => void }) {
  const criar = useCriarForma();
  const atualizar = useAtualizarForma();
  const { forma } = props;

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<FormaPagamentoDTO['tipo']>('PIX');
  const [contaDestinoId, setContaDestinoId] = useState('');
  const [tarifa, setTarifa] = useState('0');
  const [maxParcelas, setMaxParcelas] = useState('1');
  const [dias1, setDias1] = useState('0');
  const [intervalo, setIntervalo] = useState('30');
  const [baixaAutomatica, setBaixaAutomatica] = useState(false);
  const [ativo, setAtivo] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open) return;
    setNome(forma?.nome ?? '');
    setTipo(forma?.tipo ?? 'PIX');
    setContaDestinoId(forma?.contaDestinoId ?? '');
    setTarifa(forma ? fracaoParaPct(forma.tarifa) : '0');
    setMaxParcelas(String(forma?.maxParcelas ?? 1));
    setDias1(String(forma?.diasPrimeiroVencimento ?? 0));
    setIntervalo(String(forma?.intervaloDias ?? 30));
    setBaixaAutomatica(forma?.baixaAutomatica ?? false);
    setAtivo(forma?.ativo ?? true);
    setErro(null);
  }, [props.open, forma]);

  const tarifaF = pctParaFracao(tarifa);
  const maxP = inteiro(maxParcelas);
  const d1 = inteiro(dias1);
  const iv = inteiro(intervalo);
  const baixaInvalida = baixaAutomatica && (maxP ?? 1) > 1;
  const valido =
    nome.trim().length >= 2 && tarifaF !== null && maxP !== null && maxP >= 1 && maxP <= 48 && d1 !== null && d1 <= 365 && iv !== null && iv >= 1 && iv <= 365 && !baixaInvalida;
  const busy = criar.isPending || atualizar.isPending;

  const salvar = async () => {
    if (!valido || tarifaF === null || maxP === null || d1 === null || iv === null) return;
    setErro(null);
    const body: FormaPagamentoInput = {
      nome: nome.trim(),
      tipo,
      contaDestinoId: contaDestinoId || null,
      tarifa: tarifaF,
      maxParcelas: maxP,
      diasPrimeiroVencimento: d1,
      intervaloDias: iv,
      baixaAutomatica,
      ativo,
    };
    try {
      if (forma) await atualizar.mutateAsync({ id: forma.id, data: body });
      else await criar.mutateAsync(body);
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao salvar a forma de pagamento.'));
    }
  };

  return (
    <Dialog open={props.open} onClose={busy ? undefined : props.onClose} fullWidth maxWidth="sm" data-testid="forma-dialog">
      <DialogTitle>{forma ? 'Editar forma de pagamento' : 'Nova forma de pagamento'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Nome" value={nome} onChange={(e) => setNome(e.target.value)} fullWidth inputProps={{ 'data-testid': 'forma-nome' }} />
            <TextField select label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as FormaPagamentoDTO['tipo'])} fullWidth>
              {TIPOS_FORMA_PAGAMENTO.map((t) => (
                <MenuItem key={t} value={t}>
                  {TIPO_FORMA_LABEL[t]}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <TextField select label="Conta destino" value={contaDestinoId} onChange={(e) => setContaDestinoId(e.target.value)}>
            <MenuItem value="">Nenhuma</MenuItem>
            {props.contas
              .filter((c) => c.ativo)
              .map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.nome}
                </MenuItem>
              ))}
          </TextField>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Tarifa (%)"
              value={tarifa}
              onChange={(e) => setTarifa(e.target.value)}
              error={tarifaF === null}
              helperText={tarifaF === null ? 'Entre 0 e 100' : 'Informativa (não reduz o título)'}
              fullWidth
            />
            <TextField
              label="Máx. parcelas"
              value={maxParcelas}
              onChange={(e) => setMaxParcelas(e.target.value)}
              error={maxP === null || maxP < 1 || maxP > 48 || baixaInvalida}
              helperText={baixaInvalida ? 'Baixa automática aceita só 1 parcela' : '1 a 48'}
              fullWidth
            />
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Dias até 1º vencimento" value={dias1} onChange={(e) => setDias1(e.target.value)} error={d1 === null || d1 > 365} fullWidth />
            <TextField label="Intervalo entre parcelas (dias)" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} error={iv === null || iv < 1 || iv > 365} fullWidth />
          </Stack>
          <FormControlLabel
            control={<Switch checked={baixaAutomatica} onChange={(e) => setBaixaAutomatica(e.target.checked)} />}
            label="Baixa automática (o título nasce pago — PIX, dinheiro, débito)"
          />
          <FormControlLabel control={<Switch checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />} label="Ativa" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={salvar} disabled={busy || !valido} data-testid="forma-salvar">
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function FormasSection(props: { contas: ContaFinanceiraDTO[]; canConfig: boolean }) {
  const q = useFormas();
  const remover = useRemoverForma();
  const [edit, setEdit] = useState<{ open: boolean; forma: FormaPagamentoDTO | null }>({ open: false, forma: null });
  const [del, setDel] = useState<FormaPagamentoDTO | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rows = q.data?.data ?? [];
  const nomeConta = (id: string | null) => props.contas.find((c) => c.id === id)?.nome ?? '—';

  return (
    <Box data-testid="formas-section">
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" fontWeight={900} sx={{ flex: 1 }}>
          Formas de pagamento
        </Typography>
        {props.canConfig ? (
          <Button startIcon={<Add />} variant="contained" size="small" onClick={() => setEdit({ open: true, forma: null })} data-testid="forma-nova">
            Nova forma
          </Button>
        ) : null}
      </Stack>
      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar formas de pagamento.')}</Alert> : null}
      {erro ? <Alert severity="error" onClose={() => setErro(null)} sx={{ mb: 1 }}>{erro}</Alert> : null}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Nome</TableCell>
              <TableCell>Tipo</TableCell>
              <TableCell>Conta destino</TableCell>
              <TableCell align="right">Tarifa</TableCell>
              <TableCell align="right">Parcelas</TableCell>
              <TableCell>Vencimento</TableCell>
              <TableCell>Baixa auto.</TableCell>
              <TableCell>Status</TableCell>
              {props.canConfig ? <TableCell align="right">Ações</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((f) => (
              <TableRow key={f.id} data-testid="forma-row">
                <TableCell>{f.nome}</TableCell>
                <TableCell>{TIPO_FORMA_LABEL[f.tipo]}</TableCell>
                <TableCell>{nomeConta(f.contaDestinoId)}</TableCell>
                <TableCell align="right">{fracaoParaPct(f.tarifa)}%</TableCell>
                <TableCell align="right">até {f.maxParcelas}x</TableCell>
                <TableCell>
                  +{f.diasPrimeiroVencimento}d{f.maxParcelas > 1 ? ` / ${f.intervaloDias}d` : ''}
                </TableCell>
                <TableCell>{f.baixaAutomatica ? 'Sim' : 'Não'}</TableCell>
                <TableCell>{f.ativo ? <Chip size="small" color="success" label="Ativa" /> : <Chip size="small" label="Inativa" />}</TableCell>
                {props.canConfig ? (
                  <TableCell align="right">
                    <IconButton size="small" aria-label={`Editar ${f.nome}`} onClick={() => setEdit({ open: true, forma: f })} data-testid="forma-editar">
                      <Edit fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label={`Remover ${f.nome}`} onClick={() => setDel(f)} data-testid="forma-remover">
                      <Delete fontSize="small" />
                    </IconButton>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {rows.length === 0 && !q.isLoading ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <Alert severity="info">Nenhuma forma de pagamento cadastrada.</Alert>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Box>

      <FormaDialog open={edit.open} forma={edit.forma} contas={props.contas} onClose={() => setEdit({ open: false, forma: null })} />
      <ConfirmDialog
        open={Boolean(del)}
        title="Remover forma de pagamento"
        message={`Remover "${del?.nome ?? ''}"? Pagamentos já lançados são mantidos.`}
        loading={remover.isPending}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          try {
            await remover.mutateAsync(del.id);
            setErro(null);
          } catch (e) {
            setErro(apiErrorMessage(e, 'Erro ao remover a forma de pagamento.'));
          }
          setDel(null);
        }}
      />
    </Box>
  );
}

// ---------------- Contas ----------------

function ContaDialog(props: { open: boolean; conta: ContaFinanceiraDTO | null; onClose: () => void }) {
  const criar = useCriarConta();
  const atualizar = useAtualizarConta();
  const { conta } = props;
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<ContaFinanceiraDTO['tipo']>('CAIXA');
  const [saldo, setSaldo] = useState('0');
  const [ativo, setAtivo] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open) return;
    setNome(conta?.nome ?? '');
    setTipo(conta?.tipo ?? 'CAIXA');
    setSaldo(conta ? conta.saldoInicial.replace('.', ',') : '0');
    setAtivo(conta?.ativo ?? true);
    setErro(null);
  }, [props.open, conta]);

  const saldoT = saldo.trim().replace(',', '.');
  const saldoOk = /^-?\d+(\.\d{1,2})?$/.test(saldoT);
  const valido = nome.trim().length >= 2 && saldoOk;
  const busy = criar.isPending || atualizar.isPending;

  const salvar = async () => {
    if (!valido) return;
    setErro(null);
    const body = { nome: nome.trim(), tipo, saldoInicial: Number(saldoT), ativo };
    try {
      if (conta) await atualizar.mutateAsync({ id: conta.id, data: body });
      else await criar.mutateAsync(body);
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao salvar a conta.'));
    }
  };

  return (
    <Dialog open={props.open} onClose={busy ? undefined : props.onClose} fullWidth maxWidth="xs" data-testid="conta-dialog">
      <DialogTitle>{conta ? 'Editar conta' : 'Nova conta'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <TextField label="Nome" value={nome} onChange={(e) => setNome(e.target.value)} inputProps={{ 'data-testid': 'conta-nome' }} />
          <TextField select label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as ContaFinanceiraDTO['tipo'])}>
            {TIPOS_CONTA_FINANCEIRA.map((t) => (
              <MenuItem key={t} value={t}>
                {TIPO_CONTA_LABEL[t]}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Saldo inicial (R$)" value={saldo} onChange={(e) => setSaldo(e.target.value)} error={!saldoOk} helperText={!saldoOk ? 'Até 2 casas decimais' : undefined} />
          <FormControlLabel control={<Switch checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />} label="Ativa" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={salvar} disabled={busy || !valido} data-testid="conta-salvar">
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ContasSection(props: { contas: ContaFinanceiraDTO[]; canConfig: boolean; error: unknown }) {
  const remover = useRemoverConta();
  const [edit, setEdit] = useState<{ open: boolean; conta: ContaFinanceiraDTO | null }>({ open: false, conta: null });
  const [del, setDel] = useState<ContaFinanceiraDTO | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <Box data-testid="contas-section">
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" fontWeight={900} sx={{ flex: 1 }}>
          Contas
        </Typography>
        {props.canConfig ? (
          <Button startIcon={<Add />} variant="contained" size="small" onClick={() => setEdit({ open: true, conta: null })} data-testid="conta-nova">
            Nova conta
          </Button>
        ) : null}
      </Stack>
      {props.error ? <Alert severity="error">{apiErrorMessage(props.error, 'Erro ao carregar contas.')}</Alert> : null}
      {erro ? <Alert severity="error" onClose={() => setErro(null)} sx={{ mb: 1 }}>{erro}</Alert> : null}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Nome</TableCell>
              <TableCell>Tipo</TableCell>
              <TableCell align="right">Saldo inicial</TableCell>
              <TableCell>Status</TableCell>
              {props.canConfig ? <TableCell align="right">Ações</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {props.contas.map((c) => (
              <TableRow key={c.id} data-testid="conta-row">
                <TableCell>{c.nome}</TableCell>
                <TableCell>{TIPO_CONTA_LABEL[c.tipo]}</TableCell>
                <TableCell align="right">{formatBRL(c.saldoInicial)}</TableCell>
                <TableCell>{c.ativo ? <Chip size="small" color="success" label="Ativa" /> : <Chip size="small" label="Inativa" />}</TableCell>
                {props.canConfig ? (
                  <TableCell align="right">
                    <IconButton size="small" aria-label={`Editar ${c.nome}`} onClick={() => setEdit({ open: true, conta: c })} data-testid="conta-editar">
                      <Edit fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label={`Remover ${c.nome}`} onClick={() => setDel(c)} data-testid="conta-remover">
                      <Delete fontSize="small" />
                    </IconButton>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {props.contas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Alert severity="info">Nenhuma conta cadastrada.</Alert>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Box>

      <ContaDialog open={edit.open} conta={edit.conta} onClose={() => setEdit({ open: false, conta: null })} />
      <ConfirmDialog
        open={Boolean(del)}
        title="Remover conta"
        message={`Remover a conta "${del?.nome ?? ''}"?`}
        loading={remover.isPending}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          try {
            await remover.mutateAsync(del.id);
            setErro(null);
          } catch (e) {
            setErro(apiErrorMessage(e, 'Erro ao remover a conta.'));
          }
          setDel(null);
        }}
      />
    </Box>
  );
}

// ---------------- Faturamento ----------------

/** Salva na hora (independe do botão "Salvar" da página). Só renderiza para quem lê as configurações. */
function FaturamentoSection() {
  const q = useConfiguracao();
  const salvar = useAtualizarConfig();
  const canWrite = useCan('config:write');

  return (
    <Box data-testid="faturamento-section">
      <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
        Faturamento
      </Typography>
      {q.isError || salvar.isError ? (
        <Alert severity="error">{apiErrorMessage(salvar.error ?? q.error, 'Erro na configuração de faturamento.')}</Alert>
      ) : null}
      <FormControlLabel
        label="Faturar somente com pagamento lançado"
        control={
          <Switch
            data-testid="config-faturar-com-pagamento"
            checked={Boolean(q.data?.data.faturarSomenteComPagamento)}
            disabled={!canWrite || !q.data || salvar.isPending}
            onChange={(e) => salvar.mutate({ faturarSomenteComPagamento: e.target.checked })}
          />
        }
      />
    </Box>
  );
}

export function FinanceiroConfigPanel() {
  const canConfig = useCan('financeiro:config');
  const canLerConfig = useCan('config:read');
  const contasQ = useContas();
  const contas = contasQ.data?.data ?? [];

  return (
    <Stack spacing={4} sx={{ maxWidth: 1100 }} data-testid="financeiro-config-panel">
      {!canConfig ? <Alert severity="info">Somente leitura: você não tem permissão para alterar o cadastro financeiro.</Alert> : null}
      {canLerConfig ? <FaturamentoSection /> : null}
      <FormasSection contas={contas} canConfig={canConfig} />
      <ContasSection contas={contas} canConfig={canConfig} error={contasQ.error} />
      <CategoriasSection canConfig={canConfig} />
    </Stack>
  );
}
