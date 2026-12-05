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
import { useEffect, useState } from 'react';
import type { TituloReceberDTO } from '@oficina/shared';

import { useBaixarTitulo, useContas } from '../../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL, formatDataCalendario, parseValorEntrada, valorParaCampo } from '../../../lib/money.js';

export function BaixarTituloDialog(props: { titulo: TituloReceberDTO | null; onClose: () => void }) {
  const { titulo } = props;
  const baixar = useBaixarTitulo();
  const contas = useContas(Boolean(titulo));

  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [contaId, setContaId] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (titulo) {
      setValor(valorParaCampo(titulo.valorAberto));
      setData('');
      setContaId('');
      setObs('');
      setErro(null);
    }
  }, [titulo]);

  if (!titulo) return null;

  const valorNum = parseValorEntrada(valor);
  const valorInvalido = valorNum === null || valorNum <= 0;

  const confirmar = async () => {
    if (valorNum === null || valorNum <= 0) return;
    setErro(null);
    try {
      await baixar.mutateAsync({
        tituloId: titulo.id,
        data: {
          valor: valorNum,
          ...(data ? { dataPagamento: data } : {}),
          ...(contaId ? { contaId } : {}),
          ...(obs.trim() ? { observacoes: obs.trim() } : {}),
        },
      });
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao baixar o título.'));
    }
  };

  return (
    <Dialog open onClose={baixar.isPending ? undefined : props.onClose} fullWidth maxWidth="xs" data-testid="baixar-titulo-dialog">
      <DialogTitle>Baixar título</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Parcela {titulo.numeroParcela}/{titulo.totalParcelas} · vence em {formatDataCalendario(titulo.vencimento)} · em aberto{' '}
            {formatBRL(titulo.valorAberto)}
          </Typography>
          {erro ? (
            <Alert severity="error" data-testid="baixar-titulo-erro">
              {erro}
            </Alert>
          ) : null}
          <TextField
            label="Valor da baixa (R$)"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            error={valorInvalido}
            helperText={valorInvalido ? 'Informe um valor maior que zero, com até 2 casas decimais.' : 'Baixa parcial é permitida.'}
            inputProps={{ 'data-testid': 'baixa-valor' }}
          />
          <TextField
            label="Data do pagamento"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            InputLabelProps={{ shrink: true }}
            helperText="Vazio = hoje"
            inputProps={{ 'data-testid': 'baixa-data' }}
          />
          <TextField select label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)} helperText="Vazio = padrão do título">
            <MenuItem value="">Padrão</MenuItem>
            {(contas.data?.data ?? [])
              .filter((c) => c.ativo)
              .map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.nome}
                </MenuItem>
              ))}
          </TextField>
          <TextField label="Observações" value={obs} onChange={(e) => setObs(e.target.value)} multiline minRows={2} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={baixar.isPending}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={confirmar} disabled={baixar.isPending || valorInvalido} data-testid="baixa-confirmar">
          Confirmar baixa
        </Button>
      </DialogActions>
    </Dialog>
  );
}
