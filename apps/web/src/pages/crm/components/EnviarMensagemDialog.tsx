import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { useEnviarMensagem } from '../../../hooks/useCrm.js';

export function EnviarMensagemDialog(props: {
  open: boolean;
  onClose: () => void;
  clienteIds: string[];
}) {
  const [mensagem, setMensagem] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const enviar = useEnviarMensagem();

  const total = props.clienteIds.length;
  const needsConfirm = total > 10;

  const canSend = useMemo(() => mensagem.trim().length > 0 && total > 0 && !enviar.isPending, [mensagem, total, enviar.isPending]);

  const doSend = async () => {
    await enviar.mutateAsync({ clienteIds: props.clienteIds, mensagem: mensagem.trim(), tipo: 'texto' });
    setMensagem('');
    setConfirmOpen(false);
    props.onClose();
  };

  return (
    <>
      <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
        <DialogTitle>Enviar mensagem</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {enviar.isError ? <Alert severity="error">Erro ao enviar mensagem.</Alert> : null}
            <Typography variant="body2" color="text.secondary">
              Enviar para <b>{total}</b> cliente(s).
            </Typography>
            <TextField
              label="Mensagem"
              multiline
              minRows={4}
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose} disabled={enviar.isPending}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={!canSend}
            onClick={() => {
              if (needsConfirm) setConfirmOpen(true);
              else void doSend();
            }}
          >
            Enviar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Confirmar disparo</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Você está prestes a enviar uma mensagem para <b>{total}</b> clientes. Confirmar?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)} disabled={enviar.isPending}>
            Voltar
          </Button>
          <Button variant="contained" onClick={() => void doSend()} disabled={!canSend}>
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

