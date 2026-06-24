import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';

import { RelatorioLayout } from './components/RelatorioLayout.js';
import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';
import { useHistoricoVeiculo } from '../../hooks/useRelatorios.js';
import { HistoricoVeiculoTimeline } from './components/HistoricoVeiculoTimeline.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now);
  de.setDate(de.getDate() - 365);
  return { periodo: 'personalizado', de: de.toISOString(), ate: now.toISOString() };
}

export function HistoricoVeiculoPage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const [veiculoId, setVeiculoId] = useState('');
  const [submittedId, setSubmittedId] = useState<string | undefined>(undefined);

  const query = useHistoricoVeiculo(submittedId);
  const data = query.data?.data;

  return (
    <RelatorioLayout
      title="Histórico do veículo"
      periodo={periodo}
      onPeriodoChange={setPeriodo}
      exportTipo="veiculo"
      exportFiltros={{ veiculoId: submittedId ?? '' }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <TextField
          size="small"
          label="Veículo ID (UUID)"
          value={veiculoId}
          onChange={(e) => setVeiculoId(e.target.value)}
          sx={{ minWidth: 360 }}
        />
        <Button variant="contained" onClick={() => setSubmittedId(veiculoId.trim() || undefined)}>
          Buscar
        </Button>
      </Stack>

      {query.isError ? <Alert severity="error">Erro ao carregar histórico.</Alert> : null}
      {data ? (
        <Box>
          <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
            {data.veiculo?.placa ?? ''} — {data.veiculo?.marca ?? ''} {data.veiculo?.modelo ?? ''}
          </Typography>
          <HistoricoVeiculoTimeline os={data.os ?? []} />
        </Box>
      ) : (
        <Alert severity="info">Informe um `veiculoId` para consultar.</Alert>
      )}
    </RelatorioLayout>
  );
}

