import { Alert, Box, Card, CardContent, Chip, Grid, Stack, Typography } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';

import { useEstoqueRelatorio } from '../../hooks/useRelatorios.js';
import { RelatorioLayout } from './components/RelatorioLayout.js';
import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';
import type { EstoqueGiroRow } from '../../services/relatorios.service.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now);
  de.setDate(de.getDate() - 30);
  return { periodo: 'personalizado', de: de.toISOString(), ate: now.toISOString() };
}

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Sem dados no período.</Alert>
    </Box>
  );
}

export function EstoquePage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const de = periodo.de ?? new Date(Date.now() - 30 * 864e5).toISOString();
  const ate = periodo.ate ?? new Date().toISOString();

  const query = useEstoqueRelatorio({ de, ate });
  const data = query.data?.data;

  const cols = useMemo<GridColDef<EstoqueGiroRow>[]>(
    () => [
      { field: 'nome', headerName: 'Produto', flex: 1, minWidth: 240 },
      { field: 'categoria', headerName: 'Categoria', width: 140 },
      { field: 'saldoAtual', headerName: 'Saldo', width: 110 },
      { field: 'quantidadeMovimentada', headerName: 'Mov.', width: 110 },
      { field: 'indiceGiro', headerName: 'Giro', width: 90, renderCell: (p) => (p.row.indiceGiro ?? 0).toString() },
    ],
    [],
  );

  return (
    <RelatorioLayout title="Estoque" periodo={periodo} onPeriodoChange={setPeriodo} exportTipo="estoque" exportFiltros={{ de, ate }}>
      {query.isError ? <Alert severity="error">Erro ao carregar relatório de estoque.</Alert> : null}

      <Grid container spacing={2}>
        <Grid item xs={12} md={8}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Giro de peças
              </Typography>
              <Box sx={{ height: 420 }}>
                <DataGrid
                  rows={data?.giro ?? []}
                  columns={cols}
                  loading={query.isLoading}
                  disableRowSelectionOnClick
                  slots={{ noRowsOverlay: EmptyOverlay }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Alertas de reposição
              </Typography>
              <Stack spacing={1}>
                {(data?.alertas ?? []).slice(0, 20).map((a) => (
                  <Box key={a.id} sx={{ p: 1.5, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 2 }}>
                    <Typography fontWeight={900}>{a.nome}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {a.categoria} · {a.estoque} / mín {a.estoqueMinimo}
                    </Typography>
                    <Box sx={{ mt: 0.5 }}>
                      <Chip size="small" label="Crítico" color="error" variant="outlined" />
                    </Box>
                  </Box>
                ))}
                {!(data?.alertas ?? []).length ? <Alert severity="success">Sem alertas.</Alert> : null}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </RelatorioLayout>
  );
}

