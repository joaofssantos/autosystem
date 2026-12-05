import { Add } from '@mui/icons-material';
import { Alert, Box, Button, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useOsList } from '../../hooks/useOs.js';
import type { OsRow, StatusOs } from '../../services/os.service.js';
import { OsStatusBadge } from './components/OsStatusBadge.js';
import { OsFaturadaChip } from './components/OsFaturadaChip.js';

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhuma OS encontrada.</Alert>
    </Box>
  );
}

const statusTabs: Array<{ label: string; value: StatusOs | 'ALL' }> = [
  { label: 'Todas', value: 'ALL' },
  { label: 'Abertas', value: 'ABERTA' },
  { label: 'Aguardando aprovação', value: 'AGUARDANDO_APROVACAO' },
  { label: 'Aprovadas', value: 'APROVADA' },
  { label: 'Em execução', value: 'EM_EXECUCAO' },
  { label: 'Aguardando peça', value: 'AGUARDANDO_PECA' },
  { label: 'Prontas', value: 'PRONTA' },
  { label: 'Entregues', value: 'ENTREGUE' },
  { label: 'Canceladas', value: 'CANCELADA' },
];

export function OsListPage() {
  const nav = useNavigate();
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');

  const status = statusTabs[tab]?.value ?? 'ALL';
  const query = useOsList({ page: page + 1, pageSize, status: status === 'ALL' ? undefined : status });

  const cols = useMemo<GridColDef<OsRow>[]>(
    () => [
      { field: 'numero', headerName: 'Número', width: 120 },
      { field: 'status', headerName: 'Status', width: 180, renderCell: (p) => <OsStatusBadge status={p.row.status} /> },
      {
        field: 'faturadaEm',
        headerName: 'Faturamento',
        width: 170,
        renderCell: (p) => <OsFaturadaChip faturadaEm={p.row.faturadaEm} />,
      },
      { field: 'cliente', headerName: 'Cliente', flex: 1, minWidth: 200, renderCell: (p) => p.row.cliente?.nome ?? '' },
      {
        field: 'veiculo',
        headerName: 'Veículo',
        flex: 1,
        minWidth: 200,
        renderCell: (p) => `${p.row.veiculo?.marca ?? ''} ${p.row.veiculo?.modelo ?? ''}`.trim(),
      },
      { field: 'total', headerName: 'Total', width: 130, renderCell: (p) => `R$ ${Number(p.row.total ?? 0).toFixed(2)}` },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 140,
        sortable: false,
        filterable: false,
        renderCell: (p) => (
          <Button component={Link} to={`/os/${p.row.id}`} size="small" variant="outlined">
            Abrir
          </Button>
        ),
      },
    ],
    [],
  );

  // search placeholder: backend ainda não tem search nesta rota (será evoluído); mantemos UI sem filtrar.
  void search;

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 1 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Ordens de Serviço
        </Typography>
        <TextField size="small" label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button component={Link} to="/os/nova" startIcon={<Add />} variant="contained">
          Nova OS
        </Button>
      </Stack>

      <Tabs
        value={tab}
        onChange={(_, v) => {
          setTab(v);
          setPage(0);
        }}
        variant="scrollable"
        allowScrollButtonsMobile
      >
        {statusTabs.map((t) => (
          <Tab key={t.value} label={t.label} />
        ))}
      </Tabs>

      {query.isError ? <Alert severity="error">Erro ao carregar OS.</Alert> : null}

      <Box sx={{ height: 560, width: '100%', mt: 2 }}>
        <DataGrid
          rows={query.data?.data ?? []}
          columns={cols}
          loading={query.isLoading}
          rowCount={query.data?.meta.total ?? 0}
          onRowClick={(p) => nav(`/os/${p.row.id}`)}
          paginationMode="server"
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(m) => {
            setPage(m.page);
            setPageSize(m.pageSize);
          }}
          disableRowSelectionOnClick
          slots={{ noRowsOverlay: EmptyOverlay }}
        />
      </Box>
    </Box>
  );
}
