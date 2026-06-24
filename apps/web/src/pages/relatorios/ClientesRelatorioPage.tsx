import { Alert, Box, Card, CardContent, Grid, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridRenderCellParams } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';

import { useClientesRelatorio } from '../../hooks/useRelatorios.js';
import { RelatorioLayout } from './components/RelatorioLayout.js';
import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';
import type { ClienteInativoRow, ClienteRankingRow } from '../../services/relatorios.service.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now);
  de.setDate(de.getDate() - 90);
  return { periodo: 'personalizado', de: de.toISOString(), ate: now.toISOString() };
}

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Sem dados.</Alert>
    </Box>
  );
}

export function ClientesRelatorioPage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const [inativosDias, setInativosDias] = useState(90);

  const de = periodo.de ?? new Date(Date.now() - 90 * 864e5).toISOString();
  const ate = periodo.ate ?? new Date().toISOString();

  const query = useClientesRelatorio({ de, ate, inativosDias });
  const data = query.data?.data;

  const rankingCols = useMemo<GridColDef<ClienteRankingRow>[]>(
    () => [
      { field: 'nome', headerName: 'Cliente', flex: 1, minWidth: 220 },
      { field: 'totalOs', headerName: 'OS', width: 90 },
      {
        field: 'receitaTotal',
        headerName: 'Receita',
        width: 140,
        renderCell: (p: GridRenderCellParams<ClienteRankingRow>) => `R$ ${p.row.receitaTotal.toFixed(2)}`,
      },
      {
        field: 'ultimaVisita',
        headerName: 'Última visita',
        width: 160,
        valueGetter: (_value: unknown, row: ClienteRankingRow) => row.ultimaVisita ?? '',
      },
    ],
    [],
  );

  const inativosCols = useMemo<GridColDef<ClienteInativoRow>[]>(
    () => [
      { field: 'nome', headerName: 'Cliente', flex: 1, minWidth: 220 },
      {
        field: 'ultimaVisita',
        headerName: 'Última visita',
        width: 180,
        valueGetter: (_value: unknown, row: ClienteInativoRow) => row.ultimaVisita ?? '',
      },
    ],
    [],
  );

  return (
    <RelatorioLayout
      title="Clientes"
      periodo={periodo}
      onPeriodoChange={setPeriodo}
      exportTipo="clientes"
      exportFiltros={{ de, ate, inativosDias }}
    >
      {query.isError ? <Alert severity="error">Erro ao carregar relatório de clientes.</Alert> : null}

      <Grid container spacing={2}>
        <Grid item xs={12}>
          <TextField
            size="small"
            label="Inativos há (dias)"
            type="number"
            value={inativosDias}
            onChange={(e) => setInativosDias(Number(e.target.value || 90))}
            sx={{ maxWidth: 200, mb: 2 }}
          />
        </Grid>

        <Grid item xs={12} md={7}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Ranking por receita
              </Typography>
              <Box sx={{ height: 420 }}>
                <DataGrid
                  rows={data?.ranking ?? []}
                  columns={rankingCols}
                  loading={query.isLoading}
                  disableRowSelectionOnClick
                  slots={{ noRowsOverlay: EmptyOverlay }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                Inativos
              </Typography>
              <Box sx={{ height: 420 }}>
                <DataGrid
                  rows={data?.inativos ?? []}
                  columns={inativosCols}
                  loading={query.isLoading}
                  disableRowSelectionOnClick
                  slots={{ noRowsOverlay: EmptyOverlay }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </RelatorioLayout>
  );
}
