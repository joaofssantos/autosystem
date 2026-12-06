import { Alert, Button, Grid, Stack, Typography } from '@mui/material';
import { Link, useNavigate } from 'react-router-dom';

import { useSegmentos } from '../../hooks/useCrm.js';
import { useCan } from '../../lib/permissions.js';
import { SegmentoCard } from './components/SegmentoCard.js';

export function CrmHubPage() {
  const nav = useNavigate();
  const q = useSegmentos();

  const canFinanceiro = useCan('financeiro:read');
  const canPreventivas = useCan('preventiva:read');
  const seg = q.data?.data ?? { ativos: 0, emRisco: 0, inativos: 0, vip: 0 };

  return (
    <>
      <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          CRM
        </Typography>
        {canPreventivas ? (
          <Button component={Link} to="/crm/preventivas" variant="outlined" sx={{ mr: 1 }} data-testid="crm-preventivas-link">
            Próximas preventivas
          </Button>
        ) : null}
        {canFinanceiro ? (
          <Button component={Link} to="/crm/inadimplentes" variant="outlined" data-testid="crm-inadimplentes-link">
            Inadimplentes
          </Button>
        ) : null}
      </Stack>
      {q.isError ? <Alert severity="error">Erro ao carregar segmentos.</Alert> : null}

      <Grid container spacing={2}>
        <Grid item xs={12} sm={6} md={3}>
          <SegmentoCard segmento="ativo" label="Ativos" count={seg.ativos} onClick={() => nav('/crm/clientes?segmento=ativo')} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <SegmentoCard
            segmento="em_risco"
            label="Em risco"
            count={seg.emRisco}
            onClick={() => nav('/crm/clientes?segmento=em_risco')}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <SegmentoCard
            segmento="inativo"
            label="Inativos"
            count={seg.inativos}
            onClick={() => nav('/crm/clientes?segmento=inativo')}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <SegmentoCard segmento="vip" label="VIP" count={seg.vip} onClick={() => nav('/crm/clientes?segmento=vip')} />
        </Grid>
      </Grid>
    </>
  );
}

