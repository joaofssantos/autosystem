import { Alert, Box } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { format } from 'date-fns';
import { useMemo, useState } from 'react';

import { useAlocacoes } from '../../../hooks/usePatio.js';

function fmt(iso?: string | null) {
  if (!iso) return '—';
  return format(new Date(iso), 'dd/MM/yyyy HH:mm');
}

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhuma alocação encontrada.</Alert>
    </Box>
  );
}

export function AlocacoesGrid() {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  const query = useAlocacoes({ page: page + 1, pageSize });
  const rows = query.data?.data ?? [];
  const rowCount = query.data?.meta.total ?? 0;

  const cols = useMemo<GridColDef[]>(
    () => [
      { field: 'vaga', headerName: 'Vaga', width: 140, valueGetter: (_, r) => r.vaga?.codigo ?? '—' },
      { field: 'os', headerName: 'OS', width: 140, valueGetter: (_, r) => r.ordemServico?.numero ?? '—' },
      { field: 'placa', headerName: 'Placa', width: 140, valueGetter: (_, r) => r.ordemServico?.veiculo?.placa ?? '—' },
      { field: 'cliente', headerName: 'Cliente', flex: 1, minWidth: 160, valueGetter: (_, r) => r.ordemServico?.cliente?.nome ?? '—' },
      { field: 'funcionario', headerName: 'Funcionário', width: 180, valueGetter: (_, r) => r.funcionario?.nome ?? '—' },
      { field: 'inicio', headerName: 'Início', width: 170, valueGetter: (_, r) => fmt(r.inicio) },
      { field: 'fim', headerName: 'Fim', width: 170, valueGetter: (_, r) => fmt(r.fim) },
      { field: 'ativa', headerName: 'Ativa', width: 90, valueGetter: (_, r) => (r.ativa ? 'Sim' : 'Não') },
    ],
    [],
  );

  return (
    <Box sx={{ height: 520, width: '100%' }}>
      {query.isError ? <Alert severity="error">Erro ao carregar histórico.</Alert> : null}
      <DataGrid
        rows={rows}
        columns={cols}
        loading={query.isLoading}
        rowCount={rowCount}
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
  );
}

