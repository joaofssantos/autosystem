import { Alert, Button, Card, CardContent, Grid, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

import { useDesempenho } from '../../../hooks/useDesempenho.js';
import { useCan } from '../../../lib/permissions.js';
import { formatBRL } from '../../../lib/money.js';

const pct = (v: string | null | undefined) => (v == null ? '—' : `${v.replace('.', ',')}%`);

/** Cartão-resumo "Guia do mês" (W2-6): só OWNER/MANAGER. Sem calendário, só convida a indicar os dias úteis. */
export function GuiaDoMesCard() {
  const pode = useCan('custo:ver');
  const q = useDesempenho(undefined, pode);
  if (!pode) return null;
  const d = q.data;
  if (!d) return null;

  return (
    <Card sx={{ borderRadius: 3, mb: 2 }} data-testid="guia-do-mes">
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          <Typography fontWeight={900} sx={{ flex: 1 }}>
            Guia do mês
          </Typography>
          <Button size="small" component={Link} to="/relatorios/desempenho" data-testid="guia-do-mes-abrir">
            Ver desempenho
          </Button>
        </Stack>
        {!d.calendarioInformado ? (
          <Alert severity="info" data-testid="guia-do-mes-convite">
            Indique os dias úteis do mês para acompanhar o ritmo da meta.
          </Alert>
        ) : (
          <Grid container spacing={2}>
            <Grid item xs={6} md={3}>
              <Typography variant="caption" color="text.secondary">
                Performance
              </Typography>
              <Typography variant="h6" fontWeight={900} data-testid="guia-performance">
                {pct(d.performancePct)}
              </Typography>
            </Grid>
            <Grid item xs={6} md={3}>
              <Typography variant="caption" color="text.secondary">
                Custo com fornecedor
              </Typography>
              <Typography variant="h6" fontWeight={900} data-testid="guia-cf">
                {pct(d.custoFornecedor?.pct)}
              </Typography>
            </Grid>
            <Grid item xs={6} md={3}>
              <Typography variant="caption" color="text.secondary">
                Quantidade
              </Typography>
              <Typography variant="h6" fontWeight={900} data-testid="guia-qtd">
                {d.quantidade?.qtd ?? 0}
              </Typography>
            </Grid>
            <Grid item xs={6} md={3}>
              <Typography variant="caption" color="text.secondary">
                Ticket
              </Typography>
              <Typography variant="h6" fontWeight={900} data-testid="guia-ticket">
                {formatBRL(d.ticket?.valor)}
              </Typography>
            </Grid>
          </Grid>
        )}
      </CardContent>
    </Card>
  );
}
