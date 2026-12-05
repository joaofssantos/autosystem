import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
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
import { Controller, useForm } from 'react-hook-form';
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { type AdicionarItemInput } from '@oficina/shared';
import { useAdicionarItem } from '../../../hooks/useOs.js';
import { textoLimite, useLimitesDaOs } from '../../../hooks/useLimites.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import {
  listarFuncionarios,
  listarProdutos,
  listarTipoServicos,
  resolverTempario,
  type OsDetalhe,
} from '../../../services/os.service.js';

const FormSchema = z
  .object({
    grupoId: z.string().uuid().optional(),
    tipo: z.enum(['PECA', 'MAO_OBRA']),
    produtoId: z.string().uuid().optional(),
    tipoServicoId: z.string().uuid().optional(),
    funcionarioId: z.string().uuid().optional(),
    descricao: z.string().min(1),
    quantidade: z.coerce.number().positive().default(1),
    precoUnitario: z.coerce.number().min(0).default(0),
    desconto: z.coerce.number().min(0).max(1).default(0),
    fornecidoPeloCliente: z.boolean().default(false),
    observacoes: z.string().optional(),
  })
  .refine((d) => (d.tipo === 'PECA' ? Boolean(d.produtoId) : Boolean(d.tipoServicoId)), {
    message: 'PECA requer produtoId; MAO_OBRA requer tipoServicoId',
    path: ['tipo'],
  });

type FormValues = z.input<typeof FormSchema>;

export function AdicionarItemDialog(props: { open: boolean; onClose: () => void; os: OsDetalhe }) {
  const adicionar = useAdicionarItem();

  const produtosQuery = useQuery({ queryKey: ['os', 'produtos'], queryFn: listarProdutos });
  const servicosQuery = useQuery({ queryKey: ['os', 'servicos'], queryFn: listarTipoServicos });
  const funcionariosQuery = useQuery({ queryKey: ['os', 'funcionarios'], queryFn: listarFuncionarios });

  const produtos = produtosQuery.data?.data ?? [];
  const servicos = servicosQuery.data?.data ?? [];
  const funcionarios = funcionariosQuery.data?.data ?? [];

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      tipo: 'PECA',
      descricao: '',
      quantidade: 1,
      precoUnitario: 0,
      desconto: 0,
      fornecidoPeloCliente: false,
    },
  });

  const tipo = form.watch('tipo');
  const limites = useLimitesDaOs(props.os.id, props.open).data?.data;
  const fornecidoPeloCliente = form.watch('fornecidoPeloCliente');
  const limiteDoItem =
    tipo === 'MAO_OBRA' ? limites?.servicos : fornecidoPeloCliente ? undefined : limites?.pecas;
  const produtoId = form.watch('produtoId');
  const tipoServicoId = form.watch('tipoServicoId');

  useEffect(() => {
    if (tipo === 'PECA' && produtoId) {
      const p = produtos.find((x) => x.id === produtoId);
      if (p) {
        form.setValue('descricao', p.nome);
        form.setValue('precoUnitario', Number(p.precoVenda ?? 0));
      }
    }
  }, [tipo, produtoId, produtos, form]);

  const veiculoAno = props.os.veiculo?.anoModelo ?? props.os.veiculo?.anoFabricacao ?? undefined;
  const resolverParams = useMemo(() => {
    if (tipo !== 'MAO_OBRA' || !tipoServicoId) return null;
    return {
      tipoServicoId,
      marca: props.os.veiculo?.marca,
      modelo: props.os.veiculo?.modelo,
      ano: veiculoAno ?? undefined,
    };
  }, [tipo, tipoServicoId, props.os.veiculo?.marca, props.os.veiculo?.modelo, veiculoAno]);

  const temparioQuery = useQuery({
    queryKey: ['os', 'resolver-tempario', resolverParams],
    queryFn: () => resolverTempario(resolverParams!),
    enabled: Boolean(resolverParams),
  });

  useEffect(() => {
    if (tipo !== 'MAO_OBRA') return;
    const tempo = temparioQuery.data?.data.tempoHoras;
    if (typeof tempo === 'number') {
      // não calcula valor aqui; apenas sugestão de horas no campo quantidade
      form.setValue('quantidade', tempo);
    }
  }, [tipo, temparioQuery.data, form]);

  const submit = form.handleSubmit(async (values) => {
    try {
      await adicionar.mutateAsync({ osId: props.os.id, data: values as AdicionarItemInput });
    } catch {
      return; // o motivo aparece no alerta; o formulário fica como está
    }
    form.reset({ tipo: 'PECA', descricao: '', quantidade: 1, precoUnitario: 0, desconto: 0, fornecidoPeloCliente: false });
    props.onClose();
  });

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Adicionar item</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {adicionar.isError ? <Alert severity="error">{apiErrorMessage(adicionar.error, 'Erro ao adicionar item.')}</Alert> : null}
          <Controller
            control={form.control}
            name="tipo"
            render={({ field }) => (
              <TextField {...field} select SelectProps={{ native: true }} label="Tipo">
                <option value="PECA">PEÇA</option>
                <option value="MAO_OBRA">MÃO DE OBRA</option>
              </TextField>
            )}
          />

          {tipo === 'PECA' ? (
            <Controller
              control={form.control}
              name="produtoId"
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  SelectProps={{ native: true }}
                  label="Produto"
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                >
                  <option value="" disabled>
                    Selecione...
                  </option>
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </TextField>
              )}
            />
          ) : (
            <>
              <Controller
                control={form.control}
                name="tipoServicoId"
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    select
                    SelectProps={{ native: true }}
                    label="Tipo de serviço"
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  >
                    <option value="" disabled>
                      Selecione...
                    </option>
                    {servicos.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </TextField>
                )}
              />
              <Controller
                control={form.control}
                name="funcionarioId"
                render={({ field }) => (
                  <TextField {...field} select SelectProps={{ native: true }} label="Funcionário (opcional)">
                    <option value="">—</option>
                    {funcionarios.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </TextField>
                )}
              />
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  Tempário:
                </Typography>
                <Typography variant="body2" fontWeight={800}>
                  {temparioQuery.data?.data.tempoHoras ?? '—'} h
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  ({temparioQuery.data?.data.fonte ?? 'manual'})
                </Typography>
              </Stack>
            </>
          )}

          <Controller
            control={form.control}
            name="descricao"
            render={({ field, fieldState }) => (
              <TextField {...field} label="Descrição" error={!!fieldState.error} helperText={fieldState.error?.message} />
            )}
          />
          <Controller
            control={form.control}
            name="quantidade"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label={tipo === 'MAO_OBRA' ? 'Horas' : 'Quantidade'}
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={form.control}
            name="precoUnitario"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label="Preço unitário"
                error={!!fieldState.error}
                helperText={tipo === 'PECA' ? 'Snapshot do produto (será recalculado no backend)' : fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={form.control}
            name="desconto"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label="Desconto (0–1)"
                error={!!fieldState.error}
                helperText={fieldState.error?.message ?? textoLimite(limiteDoItem)}
              />
            )}
          />
          <Controller
            control={form.control}
            name="fornecidoPeloCliente"
            render={({ field }) => <FormControlLabel control={<Switch checked={field.value} onChange={(_, v) => field.onChange(v)} />} label="Fornecido pelo cliente" />}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            adicionar.reset();
            props.onClose();
          }}
          disabled={adicionar.isPending}
        >
          Cancelar
        </Button>
        <Button onClick={submit} variant="contained" disabled={adicionar.isPending}>
          Adicionar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
