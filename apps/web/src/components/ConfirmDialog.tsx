import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  message: string;
  loading?: boolean;
  confirmTestId?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={props.open} onClose={props.loading ? undefined : props.onCancel} fullWidth maxWidth="xs">
      <DialogTitle>{props.title}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mt: 1 }}>
          {props.message}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onCancel} disabled={props.loading}>
          Cancelar
        </Button>
        <Button variant="contained" color="error" onClick={props.onConfirm} disabled={props.loading} data-testid={props.confirmTestId}>
          Confirmar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

