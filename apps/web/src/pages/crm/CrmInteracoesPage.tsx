import { Alert, Box, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';

import { useInteracoes } from '../../hooks/useCrm.js';
import { InteracaoTimeline } from './components/InteracaoTimeline.js';

export function CrmInteracoesPage() {
  const [clienteId, setClienteId] = useState('');
  const q = useInteracoes({ page: 1, pageSize: 50, clienteId: clienteId.trim() || undefined });

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Interações
        </Typography>
        <TextField
          size="small"
          label="Cliente ID (opcional)"
          value={clienteId}
          onChange={(e) => setClienteId(e.target.value)}
          sx={{ width: { xs: '100%', md: 420 } }}
        />
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar interações.</Alert> : null}
      <InteracaoTimeline items={q.data?.data ?? []} loading={q.isLoading} error={q.isError} />
    </Box>
  );
}

