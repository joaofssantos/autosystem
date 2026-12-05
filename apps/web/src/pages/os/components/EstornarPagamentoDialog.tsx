import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { PagamentoOsDTO } from '@oficina/shared';

import { useEstornarPagamento } from '../../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL } from '../../../lib/money.js';

export function EstornarPagamentoDialog(props: { osId: string; pagamento: PagamentoOsDTO | null; onClose: () => void }) {
  const estornar = useEstornarPagamento();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const { pagamento } = props;

  useEffect(() => {
    if (pagamento) {
      setMotivo('');
      setErro(null);
    }
  }, [pagamento]);

  if (!pagamento) return null;

  const confirmar = async () => {
    setErro(null);
    try {
      await estornar.mutateAsync({
        osId: props.osId,
        pagamentoId: pagamento.id,
        data: motivo.trim() ? { motivo: motivo.trim() } : {},
      });
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao estornar o pagamento.'));
    }
  };

  return (
    <Dialog open onClose={estornar.isPending ? undefined : props.onClose} fullWidth maxWidth="xs" data-testid="estornar-dialog">
      <DialogTitle>Estornar pagamento</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2">
            Estornar {formatBRL(pagamento.valor)} ({pagamento.formaPagamento.nome}, {pagamento.parcelas}x)? Os títulos serão cancelados, as baixas
            estornadas e o saldo volta para a OS.
          </Typography>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <TextField
            label="Motivo (opcional)"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            multiline
            minRows={2}
            inputProps={{ maxLength: 500, 'data-testid': 'estorno-motivo' }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={estornar.isPending}>
          Cancelar
        </Button>
        <Button variant="contained" color="error" onClick={confirmar} disabled={estornar.isPending} data-testid="estorno-confirmar">
          Estornar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
