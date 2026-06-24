import { CheckCircleOutline, Replay } from '@mui/icons-material';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import type { DiagnosticoStatus } from '../../../hooks/useDiagnostico.js';

export function DiagnosticoHeader(props: {
  status: DiagnosticoStatus;
  onConcluir: () => void;
  onReabrir: () => void;
  busy?: boolean;
}) {
  return (
    <Box sx={{ mb: 2 }}>
      {props.status === 'CONCLUIDO' ? (
        <Alert
          severity="info"
          action={
            <Button startIcon={<Replay />} onClick={props.onReabrir} disabled={props.busy}>
              Reabrir
            </Button>
          }
        >
          Sessão concluída. Reabra para continuar.
        </Alert>
      ) : (
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="h6" fontWeight={900}>
            Diagnóstico IA
          </Typography>
          <Button startIcon={<CheckCircleOutline />} variant="contained" onClick={props.onConcluir} disabled={props.busy}>
            Concluir
          </Button>
        </Stack>
      )}
    </Box>
  );
}

