import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';

import { useEncerrarAlocacao } from '../../../../hooks/usePatio.js';

export function EncerrarAlocacaoDialog(props: { open: boolean; onClose: () => void; alocacaoId: string | null }) {
  const { open, onClose, alocacaoId } = props;
  const encerrar = useEncerrarAlocacao();

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Encerrar alocação</DialogTitle>
      <DialogContent>
        {encerrar.isError ? <Alert severity="error">Erro ao encerrar alocação.</Alert> : null}
        <Typography sx={{ mt: 1 }} color="text.secondary">
          Confirma encerrar a alocação ativa desta vaga?
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={encerrar.isPending}>
          Cancelar
        </Button>
        <Button
          onClick={async () => {
            if (!alocacaoId) return;
            await encerrar.mutateAsync(alocacaoId);
            onClose();
          }}
          variant="contained"
          disabled={!alocacaoId || encerrar.isPending}
        >
          Encerrar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

