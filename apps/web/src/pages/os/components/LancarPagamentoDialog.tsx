import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { useContas, useFormas, useLancarPagamento } from '../../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL, parseValorEntrada, valorParaCampo } from '../../../lib/money.js';

// Mensagem 422 de sobrepagamento: "O pagamento de R$ x passa do saldo da OS (R$ y). Para lançar mesmo assim, confirme o excedente."
const EXCEDENTE = /confirmarExcedente|passa do saldo/i;

// Troca a instrução técnica da API (nome de campo) por uma orientação sobre o botão da tela.
function mensagemExcedente(msg: string): string {
  const base = msg.replace(/\s*Para lançar mesmo assim[^.]*(?:\.|$)/i, '').trim();
  return `${base} Para lançar mesmo assim, use "Confirmar excedente e lançar".`;
}

export function LancarPagamentoDialog(props: { open: boolean; osId: string; saldoALancar: string; onClose: () => void }) {
  const lancar = useLancarPagamento();
  const formas = useFormas(props.open);
  const contas = useContas(props.open);

  const [formaId, setFormaId] = useState('');
  const [valor, setValor] = useState('');
  const [parcelas, setParcelas] = useState('1');
  const [data, setData] = useState('');
  const [contaId, setContaId] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [pedeExcedente, setPedeExcedente] = useState(false);

  const formasAtivas = useMemo(() => (formas.data?.data ?? []).filter((f) => f.ativo), [formas.data]);
  const forma = formasAtivas.find((f) => f.id === formaId);

  useEffect(() => {
    if (props.open) {
      setFormaId('');
      // Saldo zerado: campo vazio (sem erro vermelho de "valor inválido" ao abrir).
      setValor(Number(props.saldoALancar) > 0 ? valorParaCampo(props.saldoALancar) : '');
      setParcelas('1');
      setData('');
      setContaId('');
      setObs('');
      setErro(null);
      setPedeExcedente(false);
    }
  }, [props.open, props.saldoALancar]);

  const valorNum = parseValorEntrada(valor);
  const parcelasNum = Number(parcelas);
  const maxParcelas = forma?.maxParcelas ?? 1;
  const valorInvalido = valorNum === null || valorNum <= 0;
  const parcelasInvalidas = !Number.isInteger(parcelasNum) || parcelasNum < 1 || parcelasNum > maxParcelas;
  const podeEnviar = Boolean(forma) && !valorInvalido && !parcelasInvalidas;

  const enviar = async (confirmarExcedente: boolean) => {
    if (!forma || valorNum === null) return;
    setErro(null);
    try {
      await lancar.mutateAsync({
        osId: props.osId,
        data: {
          formaPagamentoId: forma.id,
          valor: valorNum,
          parcelas: parcelasNum,
          confirmarExcedente,
          ...(data ? { efetuadoEm: data } : {}),
          ...(contaId ? { contaId } : {}),
          ...(obs.trim() ? { observacoes: obs.trim() } : {}),
        },
      });
      props.onClose();
    } catch (e) {
      const msg = apiErrorMessage(e, 'Erro ao lançar o pagamento.');
      const excedente = EXCEDENTE.test(msg);
      setErro(excedente ? mensagemExcedente(msg) : msg);
      setPedeExcedente(excedente);
    }
  };

  return (
    <Dialog open={props.open} onClose={lancar.isPending ? undefined : props.onClose} fullWidth maxWidth="sm" data-testid="lancar-pagamento-dialog">
      <DialogTitle>Lançar pagamento</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Saldo a lançar: {formatBRL(props.saldoALancar)}
          </Typography>

          {erro ? (
            <Alert severity={pedeExcedente ? 'warning' : 'error'} data-testid="lancar-pagamento-erro">
              {erro}
            </Alert>
          ) : null}

          <TextField
            select
            label="Forma de pagamento"
            value={formaId}
            onChange={(e) => {
              setFormaId(e.target.value);
              setParcelas('1');
            }}
            inputProps={{ 'data-testid': 'pagamento-forma' }}
            SelectProps={{ SelectDisplayProps: { 'data-testid': 'pagamento-forma-select' } as React.HTMLAttributes<HTMLDivElement> }}
            helperText={formas.isError ? 'Erro ao carregar formas de pagamento.' : formasAtivas.length === 0 && !formas.isLoading ? 'Nenhuma forma ativa. Cadastre em Configurações → Financeiro.' : undefined}
          >
            {formasAtivas.map((f) => (
              <MenuItem key={f.id} value={f.id}>
                {f.nome}
              </MenuItem>
            ))}
          </TextField>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Valor (R$)"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              error={valor !== '' && valorInvalido}
              helperText={valor !== '' && valorInvalido ? 'Valor maior que zero, até 2 casas.' : undefined}
              inputProps={{ 'data-testid': 'pagamento-valor' }}
              fullWidth
            />
            <TextField
              label={forma ? `Parcelas (máx. ${maxParcelas})` : 'Parcelas'}
              type="number"
              value={parcelas}
              onChange={(e) => setParcelas(e.target.value)}
              error={Boolean(forma) && parcelasInvalidas}
              inputProps={{ min: 1, max: maxParcelas, 'data-testid': 'pagamento-parcelas' }}
              disabled={!forma || maxParcelas === 1}
              fullWidth
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Data do pagamento"
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              InputLabelProps={{ shrink: true }}
              helperText="Vazio = hoje"
              inputProps={{ 'data-testid': 'pagamento-data' }}
              fullWidth
            />
            <TextField select label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)} helperText="Vazio = conta da forma" fullWidth>
              <MenuItem value="">Padrão da forma</MenuItem>
              {(contas.data?.data ?? [])
                .filter((c) => c.ativo)
                .map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.nome}
                  </MenuItem>
                ))}
            </TextField>
          </Stack>

          {forma?.baixaAutomatica ? (
            <Alert severity="info">Esta forma tem baixa automática: o título já nasce pago na data informada.</Alert>
          ) : null}

          <TextField label="Observações" value={obs} onChange={(e) => setObs(e.target.value)} multiline minRows={2} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={lancar.isPending}>
          Cancelar
        </Button>
        {pedeExcedente ? (
          <Button
            color="warning"
            variant="outlined"
            onClick={() => enviar(true)}
            disabled={lancar.isPending || !podeEnviar}
            data-testid="pagamento-confirmar-excedente"
          >
            Confirmar excedente e lançar
          </Button>
        ) : null}
        <Button variant="contained" onClick={() => enviar(false)} disabled={lancar.isPending || !podeEnviar} data-testid="pagamento-confirmar">
          Lançar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
