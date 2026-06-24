import { Alert, Box, Card, CardContent, Grid, Typography } from '@mui/material';
import { ResponsiveContainer, BarChart, CartesianGrid, XAxis, YAxis, Tooltip, Bar } from 'recharts';
import { useMemo, useState } from 'react';

import { useProdutividade } from '../../hooks/useRelatorios.js';
import { RelatorioLayout } from './components/RelatorioLayout.js';
import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now);
  de.setDate(de.getDate() - 7);
  return { periodo: 'personalizado', de: de.toISOString(), ate: now.toISOString() };
}

export function ProdutividadePage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const de = periodo.de ?? new Date(Date.now() - 7 * 864e5).toISOString();
  const ate = periodo.ate ?? new Date().toISOString();

  const query = useProdutividade({ de, ate });
  const data = query.data?.data ?? [];

  const chart = useMemo(() => data.map((r) => ({ nome: r.nome, receita: r.receitaTotal })), [data]);

  return (
    <RelatorioLayout title="Produtividade" periodo={periodo} onPeriodoChange={setPeriodo} exportTipo="produtividade" exportFiltros={{ de, ate }}>
      {query.isError ? <Alert severity="error">Erro ao carregar produtividade.</Alert> : null}
      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Receita por técnico
              </Typography>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chart}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="nome" hide />
                  <YAxis dataKey="nome" type="category" width={120} />
                  <Tooltip />
                  <Bar dataKey="receita" fill="#6a1b9a" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Tabela
              </Typography>
              <Box sx={{ maxHeight: 300, overflow: 'auto' }}>
                {data.map((r) => (
                  <Box key={r.id} sx={{ py: 1, borderBottom: (t) => `1px solid ${t.palette.divider}` }}>
                    <Typography fontWeight={900}>{r.nome}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      OS: {r.totalOs} · Receita: R$ {r.receitaTotal.toFixed(2)} · Comissões: R$ {r.totalComissoes.toFixed(2)}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </RelatorioLayout>
  );
}

