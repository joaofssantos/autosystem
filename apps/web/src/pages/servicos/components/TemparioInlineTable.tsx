import { zodResolver } from '@hookform/resolvers/zod';
import { Add, Delete, Save } from '@mui/icons-material';
import { Alert, Box, Button, IconButton, Stack, TextField } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { TemparioSchema, type TemparioInput } from '@oficina/shared';
import { useCriarTempario, useDeletarTempario, useTipoServico } from '../../../hooks/useServicos.js';
import type { TemparioRow } from '../../../services/servicos.service.js';

const CreateSchema = TemparioSchema.extend({
  tempoHoras: z.coerce.number().positive().multipleOf(0.25),
  anoInicio: z.coerce.number().int().min(1900).optional(),
  anoFim: z.coerce.number().int().optional(),
});

type CreateForm = z.input<typeof CreateSchema>;

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhuma entrada de tempário.</Alert>
    </Box>
  );
}

export function TemparioInlineTable(props: { tipoServicoId: string }) {
  const serviceQuery = useTipoServico(props.tipoServicoId);
  const criar = useCriarTempario();
  const deletar = useDeletarTempario();

  const [createOpen, setCreateOpen] = useState(false);

  const rows = serviceQuery.data?.data.tempario ?? [];

  const cols = useMemo<GridColDef<TemparioRow>[]>(
    () => [
      { field: 'marca', headerName: 'Marca', width: 160, renderCell: (p) => String(p.row.marca ?? '') },
      { field: 'modelo', headerName: 'Modelo', width: 180, renderCell: (p) => String(p.row.modelo ?? '') },
      { field: 'anoInicio', headerName: 'Ano ini', width: 110, renderCell: (p) => String(p.row.anoInicio ?? '') },
      { field: 'anoFim', headerName: 'Ano fim', width: 110, renderCell: (p) => String(p.row.anoFim ?? '') },
      { field: 'tempoHoras', headerName: 'Tempo (h)', width: 120, renderCell: (p) => String(p.row.tempoHoras ?? '') },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 110,
        sortable: false,
        filterable: false,
        renderCell: (p) => (
          <IconButton
            color="error"
            onClick={async () => {
              const ok = window.confirm('Remover esta entrada de tempário?');
              if (!ok) return;
              await deletar.mutateAsync(String(p.row.id));
            }}
          >
            <Delete fontSize="small" />
          </IconButton>
        ),
      },
    ],
    [deletar],
  );

  const form = useForm<CreateForm>({
    resolver: zodResolver(CreateSchema),
    defaultValues: { tipoServicoId: props.tipoServicoId, marca: '', modelo: '', anoInicio: undefined, anoFim: undefined, tempoHoras: 1 },
  });

  const submit = form.handleSubmit(async (values) => {
    await criar.mutateAsync({
      ...values,
      tipoServicoId: props.tipoServicoId,
      marca: values.marca ? values.marca : undefined,
      modelo: values.modelo ? values.modelo : undefined,
    } as TemparioInput);
    form.reset({ tipoServicoId: props.tipoServicoId, marca: '', modelo: '', anoInicio: undefined, anoFim: undefined, tempoHoras: 1 });
    setCreateOpen(false);
  });

  return (
    <Box>
      <Stack direction="row" justifyContent="flex-end" sx={{ mb: 1 }}>
        <Button startIcon={<Add />} variant="contained" onClick={() => setCreateOpen((v) => !v)}>
          Adicionar tempário
        </Button>
      </Stack>

      {serviceQuery.isError ? <Alert severity="error">Erro ao carregar tempário.</Alert> : null}
      {deletar.isError ? <Alert severity="error">Erro ao remover tempário.</Alert> : null}

      <Box sx={{ height: 320, width: '100%' }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={serviceQuery.isLoading}
          disableRowSelectionOnClick
          slots={{ noRowsOverlay: EmptyOverlay }}
        />
      </Box>

      {createOpen ? (
        <Box sx={{ mt: 2, p: 2, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 2 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
            <Controller control={form.control} name="marca" render={({ field }) => <TextField {...field} size="small" label="Marca" />} />
            <Controller control={form.control} name="modelo" render={({ field }) => <TextField {...field} size="small" label="Modelo" />} />
            <Controller control={form.control} name="anoInicio" render={({ field }) => <TextField {...field} size="small" type="number" label="Ano início" />} />
            <Controller control={form.control} name="anoFim" render={({ field }) => <TextField {...field} size="small" type="number" label="Ano fim" />} />
            <Controller
              control={form.control}
              name="tempoHoras"
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  size="small"
                  type="number"
                  label="Tempo (h)"
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                />
              )}
            />
            <Button startIcon={<Save />} variant="contained" onClick={submit} disabled={criar.isPending}>
              Salvar
            </Button>
          </Stack>
          {criar.isError ? <Alert severity="error" sx={{ mt: 1 }}>Erro ao criar tempário.</Alert> : null}
        </Box>
      ) : null}
    </Box>
  );
}
