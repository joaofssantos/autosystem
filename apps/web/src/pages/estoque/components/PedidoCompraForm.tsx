import { zodResolver } from '@hookform/resolvers/zod';
import { Add, Delete } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Divider,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';

import { PedidoCompraSchema, type PedidoCompraInput } from '@oficina/shared';
import { api } from '../../../lib/api.js';
import { useCriarPedido, useProdutos } from '../../../hooks/useEstoque.js';

type FornecedorRow = { id: string; nome: string };

const PedidoFormSchema = PedidoCompraSchema.extend({
  itens: z
    .array(
      z.object({
        produtoId: z.string().uuid(),
        quantidade: z.coerce.number().positive(),
        precoUnitario: z.coerce.number().min(0),
      }),
    )
    .min(1),
});

type FormValues = z.input<typeof PedidoFormSchema>;

async function fetchFornecedores() {
  const res = await api.get<{ data: Array<{ id: string; nome: string }> }>('/api/v1/fornecedores', {
    params: { page: 1, pageSize: 200 },
  });
  return res.data.data;
}

export function PedidoCompraForm(props: { onCreated?: () => void }) {
  const criar = useCriarPedido();
  const produtosQuery = useProdutos({ page: 1, pageSize: 200 });
  const fornecedoresQuery = useQuery({ queryKey: ['fornecedores', 'select'], queryFn: fetchFornecedores });

  const produtos = produtosQuery.data?.data ?? [];
  const fornecedores = (fornecedoresQuery.data ?? []) satisfies FornecedorRow[];

  const form = useForm<FormValues>({
    resolver: zodResolver(PedidoFormSchema),
    defaultValues: {
      fornecedorId: '',
      observacoes: '',
      itens: [{ produtoId: '', quantidade: 1, precoUnitario: 0 }],
    },
  });

  const itens = useFieldArray({ control: form.control, name: 'itens' });

  const submit = form.handleSubmit(async (values) => {
    await criar.mutateAsync(values as PedidoCompraInput);
    form.reset({ fornecedorId: '', observacoes: '', itens: [{ produtoId: '', quantidade: 1, precoUnitario: 0 }] });
    props.onCreated?.();
  });

  return (
    <Box>
      <Stack spacing={2}>
        {criar.isError ? <Alert severity="error">Erro ao criar pedido.</Alert> : null}
        <Controller
          control={form.control}
          name="fornecedorId"
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              select
              SelectProps={{ native: true }}
              label="Fornecedor"
              error={!!fieldState.error}
              helperText={fieldState.error?.message}
            >
              <option value="" disabled>
                Selecione...
              </option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </TextField>
          )}
        />
        <Controller control={form.control} name="observacoes" render={({ field }) => <TextField {...field} label="Observações" multiline minRows={2} />} />

        <Divider />

        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="subtitle1" fontWeight={700}>
            Itens
          </Typography>
          <Button
            size="small"
            startIcon={<Add />}
            onClick={() => itens.append({ produtoId: '', quantidade: 1, precoUnitario: 0 })}
          >
            Adicionar item
          </Button>
        </Stack>

        <Stack spacing={1.5}>
          {itens.fields.map((field, idx) => (
            <Stack key={field.id} direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
              <Controller
                control={form.control}
                name={`itens.${idx}.produtoId`}
                render={({ field: produtoField, fieldState }) => (
                  <TextField
                    {...produtoField}
                    select
                    SelectProps={{ native: true }}
                    label="Produto"
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                    sx={{ minWidth: 240, flex: 1 }}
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
              <Controller
                control={form.control}
                name={`itens.${idx}.quantidade`}
                render={({ field: qtdField, fieldState }) => (
                  <TextField
                    {...qtdField}
                    type="number"
                    label="Quantidade"
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                    sx={{ width: { md: 160 } }}
                  />
                )}
              />
              <Controller
                control={form.control}
                name={`itens.${idx}.precoUnitario`}
                render={({ field: precoField, fieldState }) => (
                  <TextField
                    {...precoField}
                    type="number"
                    label="Preço unit."
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                    sx={{ width: { md: 180 } }}
                  />
                )}
              />
              <IconButton
                color="error"
                onClick={() => itens.remove(idx)}
                disabled={itens.fields.length <= 1}
                aria-label="Remover item"
              >
                <Delete fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Stack>

        {produtosQuery.isError ? <Alert severity="warning">Não foi possível carregar produtos para seleção.</Alert> : null}
        {fornecedoresQuery.isError ? <Alert severity="warning">Não foi possível carregar fornecedores para seleção.</Alert> : null}

        <Stack direction="row" justifyContent="flex-end">
          <Button variant="contained" onClick={submit} disabled={criar.isPending}>
            Criar pedido
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

