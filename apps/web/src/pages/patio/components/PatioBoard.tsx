import { AccessTime, Refresh } from '@mui/icons-material';
import { Alert, Box, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { usePatioStatus } from '../../../hooks/usePatio.js';
import { VagaCard } from './VagaCard.js';

function secondsSince(ts: number) {
  const diff = Date.now() - ts;
  return Math.max(0, Math.floor(diff / 1000));
}

export function PatioBoard() {
  const query = usePatioStatus();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!query.dataUpdatedAt) {
      setSeconds(0);
      return;
    }

    setSeconds(secondsSince(query.dataUpdatedAt));

    const interval = window.setInterval(() => setSeconds(secondsSince(query.dataUpdatedAt)), 1000);
    return () => window.clearInterval(interval);
  }, [query.dataUpdatedAt]);

  const vagas = query.data?.data ?? [];

  const content = useMemo(() => {
    if (query.isLoading) {
      return (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 2 }}>
          <CircularProgress size={18} />
          <Typography color="text.secondary">Carregando status do pátio…</Typography>
        </Stack>
      );
    }
    if (query.isError) {
      return (
        <Alert severity="error">
          Erro ao carregar status do pátio. Tente novamente.
        </Alert>
      );
    }
    if (vagas.length === 0) {
      return <Alert severity="info">Nenhuma vaga cadastrada ainda.</Alert>;
    }

    return (
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
          gap: 2,
        }}
      >
        {vagas.map((vaga) => (
          <VagaCard key={vaga.id} vaga={vaga} />
        ))}
      </Box>
    );
  }, [query.isLoading, query.isError, vagas]);

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip size="small" icon={<Refresh />} label="Polling 30s" />
          <Chip
            size="small"
            icon={<AccessTime />}
            label={query.dataUpdatedAt ? `Atualizado há ${seconds}s` : 'Ainda não atualizado'}
          />
        </Stack>
      </Stack>
      {content}
    </Box>
  );
}
