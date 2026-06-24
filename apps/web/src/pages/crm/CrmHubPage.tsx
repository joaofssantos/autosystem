import { Alert, Grid, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';

import { useSegmentos } from '../../hooks/useCrm.js';
import { SegmentoCard } from './components/SegmentoCard.js';

export function CrmHubPage() {
  const nav = useNavigate();
  const q = useSegmentos();

  const seg = q.data?.data ?? { ativos: 0, emRisco: 0, inativos: 0, vip: 0 };

  return (
    <>
      <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>
        CRM
      </Typography>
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

