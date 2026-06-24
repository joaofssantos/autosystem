import { Alert, Box, Button, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { usePesquisaPlaca } from '../../../hooks/usePesquisa.js';
import { DadosTecnicosCard } from './DadosTecnicosCard.js';

function formatPlacaInput(value: string): string {
  const raw = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 7);
  if (raw.length <= 3) return raw;
  return `${raw.slice(0, 3)}-${raw.slice(3)}`;
}

export function PlacaSearch(props: { veiculoId?: string }) {
  const [placa, setPlaca] = useState('');
  const pesquisa = usePesquisaPlaca();

  const statusData = pesquisa.statusQuery.data?.data ?? null;
  const status = statusData?.status ?? null;
  const dadosTecnicos = statusData && statusData.status === 'done' ? statusData.dadosTecnicos : null;

  const busy = pesquisa.mutation.isPending || status === 'pending' || status === 'processing';

  const helper = useMemo(() => {
    if (status === 'pending') return 'Aguardando processamento...';
    if (status === 'processing') return 'Consultando...';
    return 'Digite a placa e consulte.';
  }, [status]);

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-end' }} sx={{ mb: 2 }}>
        <TextField
          label="Placa"
          value={placa}
          onChange={(e) => setPlaca(formatPlacaInput(e.target.value))}
          placeholder="ABC-1234"
          helperText={helper}
          inputProps={{ inputMode: 'text', autoCapitalize: 'characters' }}
          sx={{ width: { xs: '100%', sm: 220 } }}
          size="small"
        />
        <Button
          variant="contained"
          disabled={busy || placa.replace(/[^a-zA-Z0-9]/g, '').length < 7}
          onClick={() => pesquisa.mutation.mutate({ placa, veiculoId: props.veiculoId })}
        >
          Consultar
        </Button>
        <Button variant="text" disabled={busy} onClick={() => { setPlaca(''); pesquisa.reset(); }}>
          Limpar
        </Button>
      </Stack>

      {pesquisa.mutation.isError ? <Alert severity="error">Erro ao iniciar consulta.</Alert> : null}
      {pesquisa.statusQuery.isError ? <Alert severity="error">Erro ao consultar status.</Alert> : null}

      {status === 'pending' || status === 'processing' ? (
        <Box sx={{ mb: 2 }}>
          <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="body2" fontWeight={700}>
              Progresso
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {pesquisa.progress}%
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={pesquisa.progress} sx={{ height: 10, borderRadius: 999 }} />
        </Box>
      ) : null}

      {status === 'done' && dadosTecnicos ? <DadosTecnicosCard dados={dadosTecnicos} /> : null}
      {status === 'done' && !dadosTecnicos ? <Alert severity="info">Nenhum dado técnico retornado.</Alert> : null}
      {status === 'error' ? <Alert severity="warning">Falha na consulta da placa. Tente novamente.</Alert> : null}
    </Box>
  );
}
