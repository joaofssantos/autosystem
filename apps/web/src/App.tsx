import { Container, Stack, Typography } from '@mui/material';

export function App() {
  return (
    <Container maxWidth="md" sx={{ py: 6 }}>
      <Stack spacing={2}>
        <Typography variant="h4" fontWeight={700}>
          Oficina SaaS
        </Typography>
        <Typography color="text.secondary">
          Scaffold do monorepo pronto. Nenhum módulo implementado ainda.
        </Typography>
      </Stack>
    </Container>
  );
}

