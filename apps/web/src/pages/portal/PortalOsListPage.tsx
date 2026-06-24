import { Alert, Box, Button, Grid, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { clearPortalToken, listarOsPortal, type PortalOsRow } from '../../services/portal.service.js';
import { PortalOsCard } from './components/PortalOsCard.js';

export function PortalOsListPage() {
  const nav = useNavigate();
  const [items, setItems] = useState<PortalOsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listarOsPortal();
        if (!mounted) return;
        setItems(res.data);
      } catch {
        if (!mounted) return;
        setError('Não foi possível carregar suas OS. Faça login novamente.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <Alert severity="info">Carregando...</Alert>;
  if (error) {
    return (
      <Stack spacing={2}>
        <Alert severity="error">{error}</Alert>
        <Button
          variant="contained"
          onClick={() => {
            clearPortalToken();
            nav('/portal');
          }}
        >
          Ir para login
        </Button>
      </Stack>
    );
  }

  return (
    <Box sx={{ p: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900}>
          Suas OS
        </Typography>
        <Button
          variant="text"
          onClick={() => {
            clearPortalToken();
            nav('/portal');
          }}
        >
          Sair
        </Button>
      </Stack>

      {items.length === 0 ? <Alert severity="info">Nenhuma OS encontrada.</Alert> : null}
      <Grid container spacing={2}>
        {items.map((os) => (
          <Grid key={os.id} item xs={12} sm={6} md={4}>
            <PortalOsCard os={os} onClick={() => nav(`/portal/os/${os.id}`)} />
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}

