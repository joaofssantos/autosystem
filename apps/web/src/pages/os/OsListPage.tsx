import { Add } from '@mui/icons-material';
import { Alert, Box, Button, Chip, FormControlLabel, MenuItem, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useOsList } from '../../hooks/useOs.js';
import { useTiposOsOpcoes } from '../../hooks/useTiposOs.js';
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

  const [soPrioritarias, setSoPrioritarias] = useState(false);
  const [tipoFiltro, setTipoFiltro] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const tiposQuery = useTiposOsOpcoes();

  // Busca por controle interno / número: espera o usuário parar de digitar.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setBuscaAplicada(search.trim());
      setPage(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const status = statusTabs[tab]?.value ?? 'ALL';
  const query = useOsList({
    page: page + 1,
    pageSize,
    status: status === 'ALL' ? undefined : status,
    ...(soPrioritarias ? { prioridade: true } : {}),
    ...(tipoFiltro ? { tipoOsId: tipoFiltro } : {}),
    ...(buscaAplicada ? { search: buscaAplicada } : {}),
  });

  const cols = useMemo<GridColDef<OsRow>[]>(
    () => [
      {
        field: 'numero',
        headerName: 'Número',
        width: 190,
        renderCell: (p) => (
          <Stack direction="row" spacing={0.75} alignItems="center">
            <span>{p.row.numero}</span>
            {p.row.prioridade ? <Chip size="small" color="error" label="Prioritária" data-testid="os-lista-prioritaria" /> : null}
          </Stack>
        ),
      },
      { field: 'tipo', headerName: 'Tipo', width: 150, renderCell: (p) => p.row.tipoOs?.nome ?? '' },
      { field: 'controleInterno', headerName: 'Controle', width: 130, renderCell: (p) => p.row.controleInterno ?? '' },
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

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 1 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Ordens de Serviço
        </Typography>
        <TextField
          size="small"
          label="Buscar (nº da OS ou controle interno)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          inputProps={{ 'data-testid': 'os-busca' }}
        />
        <TextField
          select
          size="small"
          label="Tipo"
          value={tipoFiltro}
          onChange={(e) => {
            setTipoFiltro(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 160 }}
          SelectProps={{ native: false, displayEmpty: true, SelectDisplayProps: { 'data-testid': 'os-filtro-tipo' } as object }}
        >
          <MenuItem value="">Todos os tipos</MenuItem>
          <MenuItem value="sem-tipo">Sem tipo</MenuItem>
          {(tiposQuery.data?.data ?? []).map((t) => (
            <MenuItem key={t.id} value={t.id}>
              {t.nome}
            </MenuItem>
          ))}
        </TextField>
        <FormControlLabel
          control={
            <Switch
              checked={soPrioritarias}
              onChange={(e) => {
                setSoPrioritarias(e.target.checked);
                setPage(0);
              }}
              inputProps={{ 'aria-label': 'Só prioritárias', ...({ 'data-testid': 'os-filtro-prioridade' } as object) }}
            />
          }
          label="Só prioritárias"
        />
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
