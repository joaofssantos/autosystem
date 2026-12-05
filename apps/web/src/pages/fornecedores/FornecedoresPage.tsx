import { Add, Delete, Edit } from '@mui/icons-material';
import { Alert, Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridRenderCellParams } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { useDeletarFornecedor, useFornecedores } from '../../hooks/useFornecedores.js';

type Row = {
  id: string;
  nome: string;
  documento?: string | null;
  telefone?: string | null;
  contato?: string | null;
};

export function FornecedoresPage() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  const q = useFornecedores({ page: page + 1, pageSize, search: search.trim() || undefined });
  const del = useDeletarFornecedor();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const cols = useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'nome', headerName: 'Nome', flex: 1, minWidth: 240 },
      { field: 'documento', headerName: 'Documento', width: 160, valueGetter: (_v, r) => r.documento ?? '' },
      { field: 'telefone', headerName: 'Telefone', width: 160, valueGetter: (_v, r) => r.telefone ?? '' },
      { field: 'contato', headerName: 'Contato', width: 160, valueGetter: (_v, r) => r.contato ?? '' },
      {
        field: 'acoes',
        headerName: 'Ações',
        width: 140,
        sortable: false,
        renderCell: (p: GridRenderCellParams<Row>) => (
          <Stack direction="row" spacing={0.5}>
            <IconButton
              size="small"
              component={Link}
              to={`/fornecedores/${p.row.id}/editar`}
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
          Fornecedores
        </Typography>
        <Stack direction="row" spacing={1}>
          <TextField size="small" label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button
            data-testid="btn-novo-fornecedor"
            startIcon={<Add />}
            variant="contained"
            component={Link}
            to="/fornecedores/novo"
          >
            Novo Fornecedor
          </Button>
        </Stack>
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar fornecedores.</Alert> : null}

      <Box sx={{ height: 640 }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={q.isLoading}
          rowCount={meta.total}
          onRowClick={(p) => nav(`/fornecedores/${p.row.id}/editar`)}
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
        title="Remover fornecedor"
        message="Esta ação é um soft delete. O fornecedor não aparecerá mais nas listagens."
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

