import { zodResolver } from '@hookform/resolvers/zod';
import { Add, Edit } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Controller, useForm, type UseFormReturn } from 'react-hook-form';

import { ExcluidosButton } from '../../../components/ExcluidosButton.js';
import { ValidadeCampos, ValidadeKmForm, ValidadeMesesForm } from '../../../components/ValidadeCampos.js';
import { z } from 'zod';

import { calcularMargens, LucroPadraoSchema, ProdutoSchema, type ProdutoInput } from '@oficina/shared';
import { useConfiguracao } from '../../../hooks/useConfiguracao.js';
import { useAtualizarProduto, useCriarProduto, useProdutos } from '../../../hooks/useEstoque.js';
import { useCan } from '../../../lib/permissions.js';
import type { ProdutoRow } from '../../../services/estoque.service.js';
import { EstoqueAlertaBadge } from './EstoqueAlertaBadge.js';
import { EstoqueAtualChip } from './EstoqueAtualChip.js';
import { acimaDoTeto, formatPct, MSG_TETO, numeroDoCampo, Precificacao } from './Precificacao.js';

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

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Nenhum produto encontrado.</Alert>
    </Box>
  );
}

const ProdutoFormSchema = ProdutoSchema.extend({
  precoCompra: z.coerce.number().min(0),
  // Vazio = não enviar o preço (a API calcula pelo lucro) / sem lucro padrão.
  precoVenda: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0).optional()),
  lucroPadrao: z.preprocess((v) => (v === '' || v === undefined ? null : Number(v)), LucroPadraoSchema),
  estoqueMinimo: z.coerce.number().min(0),
  validadeMeses: ValidadeMesesForm,
  validadeKm: ValidadeKmForm,
});

type ProdutoForm = z.input<typeof ProdutoFormSchema>;

export function ProdutoDataGrid() {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState<ProdutoInput['categoria'] | ''>('');
  const [apenasAlertas, setApenasAlertas] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const produtosQuery = useProdutos({
    page: page + 1,
    pageSize,
    search: search ? search : undefined,
    categoria: categoria ? categoria : undefined,
    alerta: apenasAlertas ? true : undefined,
  });

  const criar = useCriarProduto();
  const atualizar = useAtualizarProduto();

  const rows: ProdutoRow[] = produtosQuery.data?.data ?? [];
  const rowCount = produtosQuery.data?.meta.total ?? 0;

  const createForm = useForm<ProdutoForm>({
    resolver: zodResolver(ProdutoFormSchema),
    defaultValues: {
      codigo: undefined,
      partNumber: undefined,
      nome: '',
      descricao: undefined,
      categoria: 'PECA',
      unidade: 'UN',
      precoCompra: 0,
      precoVenda: '' as unknown as number,
      lucroPadrao: '' as unknown as number,
      estoqueMinimo: 0,
      localizacao: undefined,
      validadeMeses: null,
      validadeKm: null,
    },
  });

  const editForm = useForm<ProdutoForm>({
    resolver: zodResolver(ProdutoFormSchema),
    defaultValues: {
      codigo: undefined,
      partNumber: undefined,
      nome: '',
      descricao: undefined,
      categoria: 'PECA',
      unidade: 'UN',
      precoCompra: 0,
      precoVenda: '' as unknown as number,
      lucroPadrao: '' as unknown as number,
      estoqueMinimo: 0,
      localizacao: undefined,
      validadeMeses: null,
      validadeKm: null,
    },
  });

  // Só quem edita produto precisa do método (e pode lê-lo).
  const podeEditar = useCan('estoque:write');
  // W2-9: custo, margem e lucro só para quem tem `custo:ver` — a API já nem manda os campos.
  const podeVerCusto = useCan('custo:ver');
  const metodo = useConfiguracao({ enabled: podeEditar }).data?.data.metodoPreco;
  // Valores carregados na edição: o que não mudou não é enviado, e a API decide se recalcula.
  const [original, setOriginal] = useState<{ precoCompra: number; precoVenda: number; lucroPadrao: number | null } | null>(null);
  const [precoDigitado, setPrecoDigitado] = useState(false);

  const cols = useMemo<GridColDef<ProdutoRow>[]>(
    () => [
      { field: 'codigo', headerName: 'Código', width: 120, valueGetter: (_value, row) => row.codigo ?? '' },
      { field: 'nome', headerName: 'Nome', flex: 1, minWidth: 220 },
      { field: 'categoria', headerName: 'Categoria', width: 150 },
      {
        field: 'estoque',
        headerName: 'Estoque',
        width: 160,
        renderCell: (p) => (
          <Stack direction="row" spacing={1} alignItems="center">
            <EstoqueAtualChip estoque={p.row.estoque} estoqueMinimo={p.row.estoqueMinimo} unidade={p.row.unidade} />
            <EstoqueAlertaBadge estoque={p.row.estoque} estoqueMinimo={p.row.estoqueMinimo} />
          </Stack>
        ),
        sortable: false,
      },
      {
        field: 'estoqueMinimo',
        headerName: 'Mínimo',
        width: 110,
        renderCell: (p) => <Chip size="small" label={String(p.value ?? 0)} variant="outlined" />,
      },
      {
        field: 'precoVenda',
        headerName: 'Preço venda',
        width: 130,
        valueGetter: (_value, row) => row.precoVenda,
        renderCell: (p) => `R$ ${String(p.value ?? 0)}`,
      },
      ...(podeVerCusto ? (['margem', 'markup'] as const) : []).map((campo): GridColDef<ProdutoRow> => ({
        field: campo,
        headerName: campo === 'margem' ? 'Margem' : 'Markup',
        width: 100,
        sortable: false,
        valueGetter: (_value, row) => formatPct(calcularMargens(Number(row.precoCompra), Number(row.precoVenda))[campo]),
      })),
      {
        field: 'actions',
        headerName: 'Ações',
        width: 130,
        sortable: false,
        filterable: false,
        renderCell: (p) => (
          <Button
            size="small"
            variant="outlined"
            startIcon={<Edit fontSize="small" />}
            onClick={() => {
              setEditingId(String(p.row.id));
              setEditOpen(true);
              setPrecoDigitado(false);
              setOriginal({
                precoCompra: Number(p.row.precoCompra ?? 0),
                precoVenda: Number(p.row.precoVenda ?? 0),
                lucroPadrao: p.row.lucroPadrao == null ? null : Number(p.row.lucroPadrao),
              });
              editForm.reset({
                codigo: p.row.codigo ?? undefined,
                partNumber: p.row.partNumber ?? undefined,
                nome: p.row.nome,
                descricao: p.row.descricao ?? undefined,
                categoria: p.row.categoria,
                unidade: p.row.unidade,
                precoCompra: Number(p.row.precoCompra ?? 0),
                precoVenda: Number(p.row.precoVenda ?? 0),
                lucroPadrao: p.row.lucroPadrao == null ? ('' as unknown as number) : Number(p.row.lucroPadrao),
                estoqueMinimo: Number(p.row.estoqueMinimo ?? 0),
                localizacao: p.row.localizacao ?? undefined,
                validadeMeses: p.row.validadeMeses ?? null,
                validadeKm: p.row.validadeKm ?? null,
              });
            }}
          >
            Editar
          </Button>
        ),
      },
    ],
    [editForm, podeVerCusto],
  );

  const submitCreate = createForm.handleSubmit(async (values) => {
    try {
      await criar.mutateAsync(values as ProdutoInput);
      createForm.reset();
      setCreateOpen(false);
    } catch {
      // erro já refletido via `criar.isError`/`criar.error`
    }
  });

  const submitEdit = editForm.handleSubmit(async (values) => {
    if (!editingId) return;
    try {
      const data = { ...(values as ProdutoInput) } as Partial<ProdutoInput>;
      // Preço não tocado e lucro igual ficam fora do corpo (preço manual só quando a pessoa o informa).
      if (!precoDigitado) delete data.precoVenda;
      if (data.lucroPadrao === original?.lucroPadrao) delete data.lucroPadrao;
      await atualizar.mutateAsync({ id: editingId, data });
      setEditOpen(false);
      setEditingId(null);
    } catch {
      // erro já refletido via `atualizar.isError`/`atualizar.error`
    }
  });

  const mudouBase = (custo: unknown, lucro: unknown) =>
    !!original && (numeroDoCampo(custo) !== original.precoCompra || numeroDoCampo(lucro) !== original.lucroPadrao);

  const camposPreco = (form: UseFormReturn<ProdutoForm>, edicao: boolean) => {
    const custo = form.watch('precoCompra');
    const lucro = form.watch('lucroPadrao');
    const precoVenda = form.watch('precoVenda');
    return (
      <>
        {podeVerCusto ? (
        <>
        <Controller
          control={form.control}
          name="precoCompra"
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              type="number"
              label="Preço compra"
              error={!!fieldState.error || acimaDoTeto(field.value)}
              helperText={acimaDoTeto(field.value) ? MSG_TETO : fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={form.control}
          name="lucroPadrao"
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              value={field.value ?? ''}
              type="number"
              label="Lucro padrão (%)"
              error={!!fieldState.error}
              helperText={fieldState.error?.message}
            />
          )}
        />
        </>
        ) : null}
        <Controller
          control={form.control}
          name="precoVenda"
          render={({ field }) => (
            <TextField
              {...field}
              value={field.value ?? ''}
              type="number"
              label="Preço venda"
              error={acimaDoTeto(field.value)}
              helperText={acimaDoTeto(field.value) ? MSG_TETO : undefined}
              onChange={(e) => {
                setPrecoDigitado(e.target.value !== '');
                field.onChange(e);
              }}
            />
          )}
        />
        {podeVerCusto ? (
        <Precificacao
          custo={custo}
          lucro={lucro}
          precoVenda={precoVenda}
          metodo={metodo}
          recalcula={
            edicao ? !precoDigitado && mudouBase(custo, lucro) : numeroDoCampo(precoVenda) === null
          }
          onUsar={(v) => {
            setPrecoDigitado(true);
            form.setValue('precoVenda', v, { shouldDirty: true });
          }}
        />
        ) : null}
      </>
    );
  };

  const listarErro = produtosQuery.isError ? getErrorMessage(produtosQuery.error, 'Erro ao carregar produtos.') : null;
  const criarErro = criar.isError ? getErrorMessage(criar.error, 'Erro ao criar produto.') : null;
  const atualizarErro = atualizar.isError ? getErrorMessage(atualizar.error, 'Erro ao atualizar produto.') : null;

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 1 }}>
        <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>
          Produtos
        </Typography>
        <ExcluidosButton recurso="produtos" rotulo="Produtos" rota="/api/v1/estoque/produtos" colunas={[{ titulo: 'Código', valor: (l) => String(l.codigo ?? '') }, { titulo: 'Nome', valor: (l) => String(l.nome ?? '') }]} />
        <TextField
          size="small"
          label="Buscar"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <TextField
          size="small"
          label="Categoria"
          select
          SelectProps={{ native: true }}
          // E2: com <select> nativo e valor vazio ("Todas") o rótulo precisa ficar recolhido, senão sobrepõe.
          InputLabelProps={{ shrink: true }}
          value={categoria}
          onChange={(e) => {
            setCategoria(e.target.value as ProdutoInput['categoria'] | '');
            setPage(0);
          }}
          sx={{ minWidth: 160 }}
        >
          <option value="">Todas</option>
          {ProdutoSchema.shape.categoria.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </TextField>
        <FormControlLabel
          control={<Switch checked={apenasAlertas} onChange={(_, v) => setApenasAlertas(v)} />}
          label="Apenas alertas"
        />
        <Button startIcon={<Add />} variant="contained" onClick={() => {
          setPrecoDigitado(false);
          setCreateOpen(true);
        }}>
          Novo
        </Button>
      </Stack>

      {listarErro ? <Alert severity="error">{listarErro}</Alert> : null}

      <Box sx={{ height: 560, width: '100%' }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={produtosQuery.isLoading}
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
        <DialogTitle>Novo produto</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {criarErro ? <Alert severity="error">{criarErro}</Alert> : null}
            <Controller
              control={createForm.control}
              name="codigo"
              render={({ field }) => <TextField {...field} label="Código" />}
            />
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
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  SelectProps={{ native: true }}
                  label="Categoria"
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                >
                  {ProdutoSchema.shape.categoria.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller control={createForm.control} name="unidade" render={({ field }) => <TextField {...field} label="Unidade" />} />
            {camposPreco(createForm, false)}
            <Controller control={createForm.control} name="estoqueMinimo" render={({ field }) => <TextField {...field} type="number" label="Estoque mínimo" />} />
            <Controller control={createForm.control} name="localizacao" render={({ field }) => <TextField {...field} label="Localização" />} />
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
        <DialogTitle>Editar produto</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {atualizarErro ? <Alert severity="error">{atualizarErro}</Alert> : null}
            <Controller control={editForm.control} name="codigo" render={({ field }) => <TextField {...field} label="Código" />} />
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
                  {ProdutoSchema.shape.categoria.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller control={editForm.control} name="unidade" render={({ field }) => <TextField {...field} label="Unidade" />} />
            {camposPreco(editForm, true)}
            <Controller control={editForm.control} name="estoqueMinimo" render={({ field }) => <TextField {...field} type="number" label="Estoque mínimo" />} />
            <Controller control={editForm.control} name="localizacao" render={({ field }) => <TextField {...field} label="Localização" />} />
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
    </Box>
  );
}
