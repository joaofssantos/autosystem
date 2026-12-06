import { Add, Delete, Edit } from '@mui/icons-material';
import { Alert, Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridRenderCellParams } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { useDeletarVeiculo, useVeiculos } from '../../hooks/useVeiculos.js';
import { ExcluidosButton } from '../../components/ExcluidosButton.js';

type Row = {
  id: string;
  placa: string;
  marca: string;
  modelo: string;
  ano: number;
  cor?: string | null;
  km: number;
  cliente?: { id: string; nome: string } | null;
};

export function VeiculosPage() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const q = useVeiculos({ page: page + 1, pageSize, search: search.trim() || undefined });
  const del = useDeletarVeiculo();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const cols = useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'placa', headerName: 'Placa', width: 140 },
      { field: 'marca', headerName: 'Marca', width: 140 },
      { field: 'modelo', headerName: 'Modelo', width: 180 },
      { field: 'ano', headerName: 'Ano', width: 90 },
      { field: 'cor', headerName: 'Cor', width: 120, valueGetter: (_v, r) => r.cor ?? '' },
      { field: 'km', headerName: 'KM', width: 110 },
      { field: 'cliente', headerName: 'Cliente', flex: 1, minWidth: 220, valueGetter: (_v, r) => r.cliente?.nome ?? '' },
      {
        field: 'acoes',
        headerName: 'Ações',
        width: 120,
        sortable: false,
        renderCell: (p: GridRenderCellParams<Row>) => (
          <Stack direction="row" spacing={0.5}>
            <IconButton
              size="small"
              component={Link}
              to={`/veiculos/${p.row.id}/editar`}
              onClick={(e) => e.stopPropagation()}
            >
              <Edit fontSize="small" />
            </IconButton>
            <IconButton
              aria-label="Excluir"
              size="small"
              color="error"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmId(p.row.id);
              }}
            >
              <Delete fontSize="small" />
            </IconButton>
          </Stack>
        ),
      },
    ],
    [],
  );

  const rows = (q.data?.data ?? []) as Row[];
  const meta = q.data?.meta ?? { total: 0, page: 1, pageSize, totalPages: 1 };

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Veículos
        </Typography>
        <Stack direction="row" spacing={1}>
          <ExcluidosButton recurso="veiculos" rotulo="Veículos" rota="/api/v1/veiculos" colunas={[{ titulo: 'Placa', valor: (l) => String(l.placa ?? '') }, { titulo: 'Veículo', valor: (l) => `${String(l.marca ?? '')} ${String(l.modelo ?? '')}`.trim() }, { titulo: 'Cliente', valor: (l) => String((l.cliente as { nome?: string } | undefined)?.nome ?? '') }]} />
          <TextField size="small" label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button
            data-testid="btn-novo-veiculo"
            startIcon={<Add />}
            variant="contained"
            component={Link}
            to="/veiculos/novo"
          >
            Novo Veículo
          </Button>
        </Stack>
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar veículos.</Alert> : null}

      <Box sx={{ height: 640 }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={q.isLoading}
          rowCount={meta.total}
          onRowClick={(p) => nav(`/veiculos/${p.row.id}`)}
          paginationMode="server"
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(m) => {
            setPage(m.page);
            setPageSize(m.pageSize);
          }}
          pageSizeOptions={[10, 20, 50]}
          disableRowSelectionOnClick
        />
      </Box>

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Remover veículo"
        message="Esta ação é um soft delete. O veículo não aparecerá mais nas listagens."
        loading={del.isPending}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => {
          if (!confirmId) return;
          try {
            await del.mutateAsync(confirmId);
          } catch {}
          setConfirmId(null);
        }}
      />
    </Box>
  );
}
