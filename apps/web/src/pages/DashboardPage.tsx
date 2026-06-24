import { Alert, Box, Typography } from '@mui/material';

export function DashboardPage() {
  return (
    <Box>
      <Typography variant="h5" fontWeight={800} sx={{ mb: 1 }}>
        Dashboard
      </Typography>
      <Alert severity="info">Placeholder — MOD-07 ainda não implementado.</Alert>
    </Box>
  );
}

