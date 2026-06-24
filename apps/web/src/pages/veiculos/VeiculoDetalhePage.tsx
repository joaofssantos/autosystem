import { ArrowBack, Edit } from '@mui/icons-material';
import { Alert, Box, Button, Divider, Stack, Typography } from '@mui/material';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { useVeiculo } from '../../hooks/useVeiculos.js';

export function VeiculoDetalhePage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;
  const q = useVeiculo(id);

  if (!id) return <Alert severity="error">Veículo inválido.</Alert>;
  if (q.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (q.isError || !q.data) return <Alert severity="error">Veículo não encontrado.</Alert>;

  const v: any = q.data.data;

  return (
    <Box sx={{ maxWidth: 980 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/veiculos')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          {v.placa}
        </Typography>
        <Button startIcon={<Edit />} component={Link} to={`/veiculos/${id}/editar`} variant="outlined">
          Editar
        </Button>
      </Stack>

      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">
          {v.marca} {v.modelo} · {v.ano} · KM {v.km}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Cliente: {v.cliente?.nome ?? '—'}
        </Typography>
      </Stack>

      <Divider sx={{ my: 2 }} />

      {v.dadosTecnicos ? (
        <Box>
          <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
            Dados técnicos
          </Typography>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(v.dadosTecnicos, null, 2)}</pre>
        </Box>
      ) : (
        <Alert severity="warning">Veículo sem dados técnicos. Use “Pesquisa → Placa” para consultar.</Alert>
      )}

      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
        Últimas OS
      </Typography>
      {Array.isArray(v.ordensServico) && v.ordensServico.length ? (
        <Stack spacing={0.5}>
          {v.ordensServico.map((os: any) => (
            <Typography key={os.id} variant="body2">
              <Link to={`/os/${os.id}`}>{os.numero}</Link> · {os.status}
            </Typography>
          ))}
        </Stack>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Nenhuma OS encontrada.
        </Typography>
      )}
    </Box>
  );
}

