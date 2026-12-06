import { Add, Delete, Edit } from '@mui/icons-material';
import { Alert, Box, Button, Chip, IconButton, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridRenderCellParams } from '@mui/x-data-grid';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { EmptyState } from '../../components/EmptyState.js';
import { ErrorState } from '../../components/ErrorState.js';
import { useClientes, useDeletarCliente } from '../../hooks/useClientes.js';
import { ExcluidosButton } from '../../components/ExcluidosButton.js';
function useDebounced(value: string, delayMs: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return v;
}

type Row = {
  id: string;
  tipo: 'PF' | 'PJ';
  nome: string;
  telefone?: string | null;
  whatsapp?: string | null;
  _count?: { veiculos: number };
};

function EmptyOverlay() {
  return <EmptyState title="Nenhum cliente" description="Cadastre seu primeiro cliente." actionLabel="Novo cliente" onAction={() => {}} />;
}

export function ClientesPage() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const [tipo, setTipo] = useState<'PF' | 'PJ' | ''>('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  const q = useClientes({ page: page + 1, pageSize, search: debounced.trim() || undefined, tipo: tipo || undefined });
  const del = useDeletarCliente();

  const [confirmId, setConfirmId] = useState<string | null>(null);

  const cols = useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'nome', headerName: 'Nome', flex: 1, minWidth: 220 },
      {
        field: 'tipo',
        headerName: 'Tipo',
        width: 90,
        renderCell: (p: GridRenderCellParams<Row>) => <Chip size="small" label={p.row.tipo} />,
      },
      { field: 'telefone', headerName: 'Telefone', width: 160, valueGetter: (_v, r) => r.telefone ?? '' },
      { field: 'whatsapp', headerName: 'WhatsApp', width: 160, valueGetter: (_v, r) => r.whatsapp ?? '' },
      {
        field: 'veiculos',
        headerName: 'Qtd Veículos',
        width: 130,
        valueGetter: (_v, r) => r._count?.veiculos ?? 0,
      },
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
              to={`/clientes/${p.row.id}/editar`}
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
          Clientes
        </Typography>
        <Stack direction="row" spacing={1}>
          <ExcluidosButton recurso="clientes" rotulo="Clientes" rota="/api/v1/clientes" colunas={[{ titulo: 'Nome', valor: (l) => String(l.nome ?? '') }, { titulo: 'Documento', valor: (l) => String(l.documento ?? '') }]} />
          <TextField size="small" label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          <TextField
            size="small"
            select
            SelectProps={{ native: true }}
            label="Tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as any)}
            sx={{ width: 140 }}
          >
            <option value="">Todos</option>
            <option value="PF">PF</option>
            <option value="PJ">PJ</option>
          </TextField>
          <Button
            data-testid="btn-novo-cliente"
            startIcon={<Add />}
            variant="contained"
            component={Link}
            to="/clientes/novo"
          >
            Novo Cliente
          </Button>
        </Stack>
      </Stack>

      {q.isError ? <ErrorState message="Erro ao carregar clientes." onRetry={() => void q.refetch()} /> : null}

      <Box sx={{ height: 640 }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={q.isLoading}
          rowCount={meta.total}
          onRowClick={(p) => nav(`/clientes/${p.row.id}`)}
          paginationMode="server"
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(m) => {
            setPage(m.page);
            setPageSize(m.pageSize);
          }}
          pageSizeOptions={[10, 20, 50]}
          disableRowSelectionOnClick
          slots={{
            noRowsOverlay: () => (
              <EmptyState
                title="Nenhum cliente"
                description="Cadastre seu primeiro cliente."
                actionLabel="Novo cliente"
                onAction={() => {
                  window.location.assign('/clientes/novo');
                }}
              />
            ),
          }}
        />
      </Box>

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Remover cliente"
        message="Esta ação é um soft delete. O cliente não aparecerá mais nas listagens."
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

      {del.isError ? <Alert severity="error" sx={{ mt: 2 }}>Não foi possível remover o cliente.</Alert> : null}
    </Box>
  );
}
