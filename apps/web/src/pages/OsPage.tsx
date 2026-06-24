import { Alert, Box, Typography } from '@mui/material';

export function OsPage() {
  return (
    <Box>
      <Typography variant="h5" fontWeight={800} sx={{ mb: 1 }}>
        Ordem de Serviço
      </Typography>
      <Alert severity="info">Placeholder — MOD-05 ainda não implementado.</Alert>
    </Box>
  );
}

