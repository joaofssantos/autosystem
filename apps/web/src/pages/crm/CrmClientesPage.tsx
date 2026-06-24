import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useClientesCrm } from '../../hooks/useCrm.js';
import type { ClienteCrmRow, SegmentoCliente } from '../../services/crm.service.js';
import { EnviarMensagemDialog } from './components/EnviarMensagemDialog.js';

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Sem dados.</Alert>
    </Box>
  );
}

type Row = ClienteCrmRow;

export function CrmClientesPage() {
  const [sp, setSp] = useSearchParams();
  const segmento = (sp.get('segmento') as SegmentoCliente | null) ?? undefined;

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<string[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);

  const q = useClientesCrm({ page: page + 1, pageSize, search: search.trim() || undefined, segmento });
  const rows = q.data?.data ?? [];
  const meta = q.data?.meta ?? { total: 0, page: 1, pageSize, totalPages: 1 };

  const cols = useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'nome', headerName: 'Cliente', flex: 1, minWidth: 220 },
      { field: 'segmento', headerName: 'Segmento', width: 120 },
      { field: 'ultimoContato', headerName: 'Último contato', width: 180, valueGetter: (_v, r) => r.ultimoContato ?? '' },
      { field: 'kmEstimado', headerName: 'KM estimado', width: 140, valueGetter: (_v, r) => (r.kmEstimado ?? null) },
    ],
    [],
  );

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Clientes CRM
        </Typography>
        <Stack direction="row" spacing={1}>
          <TextField size="small" label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          <TextField
            size="small"
            select
            SelectProps={{ native: true }}
            label="Segmento"
            value={segmento ?? ''}
            onChange={(e) => {
              const v = e.target.value as SegmentoCliente | '';
              if (!v) sp.delete('segmento');
              else sp.set('segmento', v);
              setSp(sp, { replace: true });
            }}
          >
            <option value="">Todos</option>
            <option value="ativo">Ativo</option>
            <option value="em_risco">Em risco</option>
            <option value="inativo">Inativo</option>
            <option value="vip">VIP</option>
          </TextField>
          <Button variant="contained" disabled={selected.length === 0} onClick={() => setDialogOpen(true)}>
            Enviar mensagem
          </Button>
        </Stack>
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar clientes.</Alert> : null}

      <Box sx={{ height: 620 }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={q.isLoading}
          rowCount={meta.total}
          paginationMode="server"
          pageSizeOptions={[10, 20, 50]}
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(m) => {
            setPage(m.page);
            setPageSize(m.pageSize);
          }}
          checkboxSelection
          disableRowSelectionOnClick
          onRowSelectionModelChange={(m) => setSelected(m.map(String))}
          slots={{ noRowsOverlay: EmptyOverlay }}
        />
      </Box>

      <EnviarMensagemDialog open={dialogOpen} onClose={() => setDialogOpen(false)} clienteIds={selected} />
    </Box>
  );
}
