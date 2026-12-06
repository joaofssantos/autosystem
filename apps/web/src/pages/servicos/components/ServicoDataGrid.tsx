import { zodResolver } from '@hookform/resolvers/zod';
import { Add, Delete, Edit } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { ValidadeCampos, ValidadeKmForm, ValidadeMesesForm } from '../../../components/ValidadeCampos.js';
import { z } from 'zod';

import { TipoServicoSchema, type TipoServicoInput } from '@oficina/shared';
import { useAtualizarServico, useCriarServico, useInativarServico, useServicos } from '../../../hooks/useServicos.js';
import type { TipoServicoRow } from '../../../services/servicos.service.js';
import { CategoriaServicoChip } from './CategoriaServicoChip.js';
import { TemparioInlineTable } from './TemparioInlineTable.js';

const FormSchema = TipoServicoSchema.extend({ validadeMeses: ValidadeMesesForm, validadeKm: ValidadeKmForm });
type FormValues = z.input<typeof FormSchema>;

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhum serviço encontrado.</Alert>
    </Box>
  );
}

export function ServicoDataGrid() {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [categoria, setCategoria] = useState<TipoServicoInput['categoria'] | ''>('');
  const [ativo, setAtivo] = useState<'true' | 'false' | ''>('true');

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const servicosQuery = useServicos({
    page: page + 1,
    pageSize,
    categoria: categoria ? categoria : undefined,
    ativo: ativo === '' ? undefined : ativo === 'true',
  });

  const criar = useCriarServico();
  const atualizar = useAtualizarServico();
  const inativar = useInativarServico();

  const rows = servicosQuery.data?.data ?? [];
  const rowCount = servicosQuery.data?.meta.total ?? 0;

  const createForm = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { nome: '', categoria: 'OUTROS', descricao: '', validadeMeses: null, validadeKm: null },
  });

  const editForm = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { nome: '', categoria: 'OUTROS', descricao: '', validadeMeses: null, validadeKm: null },
  });

  const cols = useMemo<GridColDef<TipoServicoRow>[]>(
    () => [
      { field: 'nome', headerName: 'Serviço', flex: 1, minWidth: 220 },
      {
        field: 'categoria',
        headerName: 'Categoria',
        width: 180,
        renderCell: (p) => <CategoriaServicoChip categoria={p.value as TipoServicoInput['categoria']} />,
      },
      {
        field: 'ativo',
        headerName: 'Ativo',
        width: 100,
        renderCell: (p) => (p.row.ativo ? 'Sim' : 'Não'),
      },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 260,
        sortable: false,
        filterable: false,
        renderCell: (p) => (
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              onClick={() => {
                setSelectedId(String(p.row.id));
                setDetailOpen(true);
              }}
            >
              Tempário
            </Button>
            <Button
              size="small"
              variant="outlined"
              startIcon={<Edit fontSize="small" />}
              onClick={() => {
                setSelectedId(String(p.row.id));
                setEditOpen(true);
                editForm.reset({
                  nome: String(p.row.nome ?? ''),
                  categoria: p.row.categoria as TipoServicoInput['categoria'],
                  descricao: p.row.descricao ?? undefined,
                  validadeMeses: p.row.validadeMeses ?? null,
                  validadeKm: p.row.validadeKm ?? null,
                });
              }}
            >
              Editar
            </Button>
            <Button
              size="small"
              color="error"
              variant="outlined"
              startIcon={<Delete fontSize="small" />}
              onClick={async () => {
                const ok = window.confirm('Inativar este serviço?');
                if (!ok) return;
                await inativar.mutateAsync(String(p.row.id));
              }}
            >
              Inativar
            </Button>
          </Stack>
        ),
      },
    ],
    [editForm, inativar],
  );

  const submitCreate = createForm.handleSubmit(async (values) => {
    await criar.mutateAsync(values as TipoServicoInput);
    createForm.reset({ nome: '', categoria: 'OUTROS', descricao: '', validadeMeses: null, validadeKm: null });
    setCreateOpen(false);
  });

  const submitEdit = editForm.handleSubmit(async (values) => {
    if (!selectedId) return;
    await atualizar.mutateAsync({ id: selectedId, data: values as Partial<TipoServicoInput> });
    setEditOpen(false);
  });

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 1 }}>
        <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>
          Serviços
        </Typography>
        <TextField
          size="small"
          label="Categoria"
          select
          SelectProps={{ native: true }}
          value={categoria}
          onChange={(e) => {
            setCategoria(e.target.value as TipoServicoInput['categoria'] | '');
            setPage(0);
          }}
          sx={{ minWidth: 200 }}
        >
          <option value="">Todas</option>
          {TipoServicoSchema.shape.categoria.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Ativo"
          select
          SelectProps={{ native: true }}
          value={ativo}
          onChange={(e) => {
            setAtivo(e.target.value as 'true' | 'false' | '');
            setPage(0);
          }}
          sx={{ minWidth: 140 }}
        >
          <option value="">Todos</option>
          <option value="true">Sim</option>
          <option value="false">Não</option>
        </TextField>
        <Button startIcon={<Add />} variant="contained" onClick={() => setCreateOpen(true)}>
          Novo
        </Button>
      </Stack>

      {servicosQuery.isError ? <Alert severity="error">Erro ao carregar serviços.</Alert> : null}

      <Box sx={{ height: 560, width: '100%' }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={servicosQuery.isLoading}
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
        <DialogTitle>Novo serviço</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {criar.isError ? <Alert severity="error">Erro ao criar serviço.</Alert> : null}
            <Controller
              control={createForm.control}
              name="nome"
              render={({ field, fieldState }) => (
                <TextField {...field} label="Nome" error={!!fieldState.error} helperText={fieldState.error?.message} />
              )}
            />
            <Controller
              control={createForm.control}
              name="categoria"
              render={({ field }) => (
                <TextField {...field} select SelectProps={{ native: true }} label="Categoria">
                  {TipoServicoSchema.shape.categoria.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller control={createForm.control} name="descricao" render={({ field }) => <TextField {...field} label="Descrição" />} />
            <ValidadeCampos control={createForm.control} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={criar.isPending}>
            Cancelar
          </Button>
          <Button onClick={submitCreate} variant="contained" disabled={criar.isPending}>
            Criar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={editOpen} onClose={() => setEditOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Editar serviço</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {atualizar.isError ? <Alert severity="error">Erro ao atualizar serviço.</Alert> : null}
            <Controller
              control={editForm.control}
              name="nome"
              render={({ field, fieldState }) => (
                <TextField {...field} label="Nome" error={!!fieldState.error} helperText={fieldState.error?.message} />
              )}
            />
            <Controller
              control={editForm.control}
              name="categoria"
              render={({ field }) => (
                <TextField {...field} select SelectProps={{ native: true }} label="Categoria">
                  {TipoServicoSchema.shape.categoria.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller control={editForm.control} name="descricao" render={({ field }) => <TextField {...field} label="Descrição" />} />
            <ValidadeCampos control={editForm.control} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)} disabled={atualizar.isPending}>
            Cancelar
          </Button>
          <Button onClick={submitEdit} variant="contained" disabled={atualizar.isPending}>
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Tempário do serviço</DialogTitle>
        <DialogContent>
          {selectedId ? <TemparioInlineTable tipoServicoId={selectedId} /> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
