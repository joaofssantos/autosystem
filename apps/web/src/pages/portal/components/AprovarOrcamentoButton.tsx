import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { useState } from 'react';

export function AprovarOrcamentoButton(props: { onConfirm: () => Promise<void>; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button variant="contained" color="success" onClick={() => setOpen(true)} disabled={props.disabled}>
        Aprovar orçamento
      </Button>
      <Dialog open={open} onClose={() => (busy ? undefined : setOpen(false))} fullWidth maxWidth="xs">
        <DialogTitle>Confirmar aprovação</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Ao aprovar, a oficina será notificada e a OS seguirá para execução. Confirmar?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await props.onConfirm();
                setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

