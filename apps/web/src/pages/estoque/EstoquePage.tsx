import { Add, Inventory2 } from '@mui/icons-material';
import { Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';

import { useCan } from '../../lib/permissions.js';
import { MovimentacaoSchema, type MovimentacaoInput } from '@oficina/shared';
import { useMovimentacoes, usePedidos, useProdutos, useReceberPedido } from '../../hooks/useEstoque.js';
import type { MovimentacaoRow, PedidoRow, ProdutoRow } from '../../services/estoque.service.js';
import { MovimentacaoDialog } from './components/MovimentacaoDialog.js';
import { PedidoCompraForm } from './components/PedidoCompraForm.js';
import { PedidoStatusStepper, type PedidoStatus } from './components/PedidoStatusStepper.js';
import { ImportarNfe } from './components/ImportarNfe.js';
import { ProdutoDataGrid } from './components/ProdutoDataGrid.js';

function getErrorMessage(err: unknown, fallback: string) {
  const anyErr = err as {
    message?: unknown;
    response?: { data?: { error?: { message?: unknown } } };
  };
  const apiMessage = anyErr?.response?.data?.error?.message;
  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) return anyErr.message;
  return fallback;
}

function EmptyOverlay(props: { text: string }) {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">{props.text}</Alert>
    </Box>
  );
}

function TabPanel(props: { value: number; index: number; children: React.ReactNode }) {
  if (props.value !== props.index) return null;
  return <Box sx={{ mt: 2 }}>{props.children}</Box>;
}

export function EstoquePage() {
  // W2-9: total do pedido de compra é custo — some para quem não tem `custo:ver`.
  const podeVerCusto = useCan('custo:ver');
  const podeImportarNfe = useCan('estoque:importar-nfe') && podeVerCusto;
  const [tab, setTab] = useState(0);

  const [movPage, setMovPage] = useState(0);
  const [movPageSize, setMovPageSize] = useState(20);
  const [movTipo, setMovTipo] = useState<MovimentacaoInput['tipo'] | ''>('');
  const [movProdutoId, setMovProdutoId] = useState<string>('');
  const [movDialogOpen, setMovDialogOpen] = useState(false);

  const [pedidoPage, setPedidoPage] = useState(0);
  const [pedidoPageSize, setPedidoPageSize] = useState(20);
  const [pedidoDialogOpen, setPedidoDialogOpen] = useState(false);

  const produtosSelectQuery = useProdutos({ page: 1, pageSize: 200 });
  const produtosOptions: ProdutoRow[] = produtosSelectQuery.data?.data ?? [];

  const movimentacoesQuery = useMovimentacoes({
    page: movPage + 1,
    pageSize: movPageSize,
    tipo: movTipo ? movTipo : undefined,
    produtoId: movProdutoId ? movProdutoId : undefined,
  });

  const pedidosQuery = usePedidos({ page: pedidoPage + 1, pageSize: pedidoPageSize });
  const receber = useReceberPedido();

  const movimentacoesErro = movimentacoesQuery.isError
    ? getErrorMessage(movimentacoesQuery.error, 'Erro ao carregar movimentações.')
    : null;
  const pedidosErro = pedidosQuery.isError ? getErrorMessage(pedidosQuery.error, 'Erro ao carregar pedidos.') : null;

  const movCols = useMemo<GridColDef<MovimentacaoRow>[]>(
    () => [
      { field: 'createdAt', headerName: 'Data', width: 190 },
      { field: 'produto', headerName: 'Produto', flex: 1, minWidth: 240, valueGetter: (_value, row) => row.produto?.nome ?? '' },
      { field: 'tipo', headerName: 'Tipo', width: 160 },
      { field: 'quantidade', headerName: 'Qtd', width: 120 },
      { field: 'motivo', headerName: 'Motivo', flex: 1, minWidth: 220 },
    ],
    [],
  );

  const pedidoCols = useMemo<GridColDef<PedidoRow>[]>(
    () => [
      { field: 'createdAt', headerName: 'Criado em', width: 190 },
      { field: 'fornecedor', headerName: 'Fornecedor', flex: 1, minWidth: 220, valueGetter: (_value, row) => row.fornecedor?.nome ?? '' },
      {
        field: 'status',
        headerName: 'Status',
        width: 320,
        renderCell: (p) => <PedidoStatusStepper status={p.value as PedidoStatus} />,
        sortable: false,
      },
      ...(podeVerCusto ? [{ field: 'total', headerName: 'Total', width: 140, renderCell: (p: { value?: unknown }) => `R$ ${String(p.value ?? 0)}` } as GridColDef<PedidoRow>] : []),
      {
        field: 'actions',
        headerName: 'Ações',
        width: 160,
        sortable: false,
        filterable: false,
        renderCell: (p) => {
          const status = p.row.status as PedidoStatus;
          if (status !== 'ENVIADO') return <Chip size="small" label="-" variant="outlined" />;
          return (
            <Button
              size="small"
              variant="contained"
              onClick={async () => {
                const ok = window.confirm('Confirmar recebimento do pedido? Isso irá gerar movimentações de ENTRADA.');
                if (!ok) return;
                await receber.mutateAsync(String(p.row.id));
              }}
              disabled={receber.isPending}
            >
              Receber
            </Button>
          );
        },
      },
    ],
    [receber, podeVerCusto],
  );

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <Inventory2 color="action" />
        <Typography variant="h5" fontWeight={800}>
          Estoque
        </Typography>
      </Stack>

      <Tabs value={tab} onChange={(_, v) => setTab(v)}>
        <Tab label="Produtos" />
        <Tab label="Movimentações" />
        <Tab label="Pedidos de Compra" />
        {podeImportarNfe ? <Tab label="Importar NF-e" /> : null}
      </Tabs>

      <TabPanel value={tab} index={0}>
        <ProdutoDataGrid />
      </TabPanel>

      <TabPanel value={tab} index={1}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 1 }}>
          <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>
            Movimentações
          </Typography>
          <TextField
            size="small"
            label="Produto"
            select
            SelectProps={{ native: true }}
            value={movProdutoId}
            onChange={(e) => {
              setMovProdutoId(e.target.value);
              setMovPage(0);
            }}
            sx={{ minWidth: 220 }}
          >
            <option value="">Todos</option>
            {produtosOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Tipo"
            select
            SelectProps={{ native: true }}
            value={movTipo}
            onChange={(e) => {
              setMovTipo(e.target.value as MovimentacaoInput['tipo'] | '');
              setMovPage(0);
            }}
            sx={{ minWidth: 180 }}
          >
            <option value="">Todos</option>
            {MovimentacaoSchema.shape.tipo.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </TextField>
          <Button startIcon={<Add />} variant="contained" onClick={() => setMovDialogOpen(true)}>
            Registrar
          </Button>
        </Stack>

        {movimentacoesErro ? <Alert severity="error">{movimentacoesErro}</Alert> : null}

        <Box sx={{ height: 560, width: '100%' }}>
          <DataGrid
            rows={movimentacoesQuery.data?.data ?? []}
            columns={movCols}
            loading={movimentacoesQuery.isLoading}
            rowCount={movimentacoesQuery.data?.meta.total ?? 0}
            paginationMode="server"
            paginationModel={{ page: movPage, pageSize: movPageSize }}
            onPaginationModelChange={(m) => {
              setMovPage(m.page);
              setMovPageSize(m.pageSize);
            }}
            disableRowSelectionOnClick
            slots={{ noRowsOverlay: () => <EmptyOverlay text="Nenhuma movimentação encontrada." /> }}
          />
        </Box>

        <MovimentacaoDialog open={movDialogOpen} onClose={() => setMovDialogOpen(false)} />
      </TabPanel>

      <TabPanel value={tab} index={2}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>
            Pedidos de compra
          </Typography>
          <Button startIcon={<Add />} variant="contained" onClick={() => setPedidoDialogOpen(true)}>
            Novo pedido
          </Button>
        </Stack>

        {pedidosErro ? <Alert severity="error">{pedidosErro}</Alert> : null}

        <Box sx={{ height: 560, width: '100%' }}>
          <DataGrid
            rows={pedidosQuery.data?.data ?? []}
            columns={pedidoCols}
            loading={pedidosQuery.isLoading}
            rowCount={pedidosQuery.data?.meta.total ?? 0}
            paginationMode="server"
            paginationModel={{ page: pedidoPage, pageSize: pedidoPageSize }}
            onPaginationModelChange={(m) => {
              setPedidoPage(m.page);
              setPedidoPageSize(m.pageSize);
            }}
            disableRowSelectionOnClick
            slots={{ noRowsOverlay: () => <EmptyOverlay text="Nenhum pedido encontrado." /> }}
          />
        </Box>

        <Dialog open={pedidoDialogOpen} onClose={() => setPedidoDialogOpen(false)} fullWidth maxWidth="md">
          <DialogTitle>Novo pedido de compra</DialogTitle>
          <DialogContent>
            <Box sx={{ mt: 1 }}>
              <PedidoCompraForm onCreated={() => setPedidoDialogOpen(false)} />
            </Box>
          </DialogContent>
        </Dialog>
      </TabPanel>
      {podeImportarNfe ? (
        <TabPanel value={tab} index={3}>
          <ImportarNfe onVerMovimentacoes={() => setTab(1)} />
        </TabPanel>
      ) : null}
    </Box>
  );
}
