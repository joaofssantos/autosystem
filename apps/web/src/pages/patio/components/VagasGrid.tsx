import { Add, Delete, Handyman } from '@mui/icons-material';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useMemo, useState } from 'react';

import { useCriarVaga, useDeletarVaga, useToggleManutencao, useVagas } from '../../../hooks/usePatio.js';
import type { VagaInput } from '@oficina/shared';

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

const VagaFormSchema = z.object({
  codigo: z.string().min(1).max(10),
  nome: z.string().min(2).max(100),
  tipo: z.enum([
    'ELEVADOR',
    'BAIA_INTERNA',
    'BAIA_EXTERNA',
    'AREA_LAVAGEM',
    'AREA_FUNILARIA',
    'ESTACIONAMENTO',
  ]),
  capacidade: z.coerce.number().int().min(1).default(1),
  observacoes: z.string().optional(),
});

type VagaForm = z.infer<typeof VagaFormSchema>;

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhuma vaga encontrada.</Alert>
    </Box>
  );
}

export function VagasGrid() {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [createOpen, setCreateOpen] = useState(false);

  const vagasQuery = useVagas({ page: page + 1, pageSize });
  const criar = useCriarVaga();
  const toggle = useToggleManutencao();
  const deletar = useDeletarVaga();

  const rows = vagasQuery.data?.data ?? [];
  const rowCount = vagasQuery.data?.meta.total ?? 0;

  const cols = useMemo<GridColDef[]>(
    () => [
      { field: 'codigo', headerName: 'Código', width: 110 },
      { field: 'nome', headerName: 'Nome', flex: 1, minWidth: 180 },
      { field: 'tipo', headerName: 'Tipo', width: 170 },
      {
        field: 'statusAtual',
        headerName: 'Status',
        width: 140,
        renderCell: (p) => {
          const v = String(p.value ?? '');
          const color = v === 'LIVRE' ? 'success' : v === 'OCUPADA' ? 'warning' : v === 'RESERVADA' ? 'info' : 'default';
          return <Chip size="small" label={v} color={color} />;
        },
      },
      { field: 'capacidade', headerName: 'Cap.', width: 90 },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 200,
        sortable: false,
        filterable: false,
        renderCell: (p) => (
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<Handyman fontSize="small" />}
              onClick={() => toggle.mutate(String(p.row.id))}
            >
              Manutenção
            </Button>
            <Button
              size="small"
              color="error"
              variant="outlined"
              startIcon={<Delete fontSize="small" />}
              onClick={() => deletar.mutate(String(p.row.id))}
            >
              Excluir
            </Button>
          </Stack>
        ),
      },
    ],
    [toggle, deletar],
  );

  const form = useForm<VagaForm>({
    resolver: zodResolver(VagaFormSchema),
    defaultValues: { codigo: '', nome: '', tipo: 'BAIA_INTERNA', capacidade: 1, observacoes: '' },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      await criar.mutateAsync(values as VagaInput);
      form.reset();
      setCreateOpen(false);
    } catch {
      // erro já refletido via `criar.isError`/`criar.error`
    }
  });

  const listarErro = vagasQuery.isError ? getErrorMessage(vagasQuery.error, 'Erro ao carregar vagas.') : null;
  const criarErro = criar.isError ? getErrorMessage(criar.error, 'Erro ao criar vaga.') : null;

  return (
    <Box>
      <Stack direction="row" justifyContent="flex-end" sx={{ mb: 1 }}>
        <Button startIcon={<Add />} variant="contained" onClick={() => setCreateOpen(true)}>
          Nova vaga
        </Button>
      </Stack>

      {listarErro ? <Alert severity="error">{listarErro}</Alert> : null}

      <Box sx={{ height: 520, width: '100%' }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={vagasQuery.isLoading}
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

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Nova vaga</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {criarErro ? <Alert severity="error">{criarErro}</Alert> : null}
            <Controller
              control={form.control}
              name="codigo"
              render={({ field, fieldState }) => (
                <TextField {...field} label="Código" error={!!fieldState.error} helperText={fieldState.error?.message} />
              )}
            />
            <Controller
              control={form.control}
              name="nome"
              render={({ field, fieldState }) => (
                <TextField {...field} label="Nome" error={!!fieldState.error} helperText={fieldState.error?.message} />
              )}
            />
            <Controller
              control={form.control}
              name="tipo"
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  SelectProps={{ native: true }}
                  label="Tipo"
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                >
                  {VagaFormSchema.shape.tipo.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller
              control={form.control}
              name="capacidade"
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  type="number"
                  label="Capacidade"
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                />
              )}
            />
            <Controller control={form.control} name="observacoes" render={({ field }) => <TextField {...field} label="Observações" />} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={criar.isPending}>
            Cancelar
          </Button>
          <Button onClick={submit} variant="contained" disabled={criar.isPending}>
            Criar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
