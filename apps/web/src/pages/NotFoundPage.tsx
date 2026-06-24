import { Box, Button, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <Box sx={{ py: 6 }}>
      <Stack spacing={2} maxWidth={520}>
        <Typography variant="h4" fontWeight={900}>
          404
        </Typography>
        <Typography color="text.secondary">Página não encontrada.</Typography>
        <Box>
          <Button component={RouterLink} to="/dashboard" variant="contained">
            Ir para Dashboard
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}

