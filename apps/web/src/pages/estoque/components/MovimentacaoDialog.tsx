import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { MovimentacaoSchema, PRECO_PRODUTO_MAXIMO, type MovimentacaoInput } from '@oficina/shared';
import { MSG_TETO } from './Precificacao.js';
import { useProdutos, useRegistrarMovimentacao } from '../../../hooks/useEstoque.js';

const FormSchema = MovimentacaoSchema.extend({
  quantidade: z.coerce.number().positive(),
  custo: z.coerce.number().min(0).lt(PRECO_PRODUTO_MAXIMO, MSG_TETO).optional(),
});

type FormValues = z.input<typeof FormSchema>;

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function MovimentacaoDialog(props: { open: boolean; onClose: () => void }) {
  const registrar = useRegistrarMovimentacao();
  const produtosQuery = useProdutos({ page: 1, pageSize: 200 });
  const produtos = produtosQuery.data?.data ?? [];

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { produtoId: '', tipo: 'ENTRADA', quantidade: 1, motivo: '' },
  });

  const submit = form.handleSubmit(async (values) => {
    const isSaida = values.tipo === 'SAIDA' || values.tipo === 'AJUSTE_NEGATIVO';
    if (isSaida) {
      const produto = produtos.find((p) => p.id === values.produtoId);
      const disponivel = produto ? toNumber(produto.estoque) : 0;
      const unidade = produto?.unidade ?? '';
      const ok = window.confirm(
        `Confirmar saída de ${values.quantidade} ${unidade}?\nDisponível: ${disponivel} ${unidade}`,
      );
      if (!ok) return;
    }

    await registrar.mutateAsync(values as MovimentacaoInput);
    form.reset();
    props.onClose();
  });

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Registrar movimentação</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {registrar.isError ? <Alert severity="error">Erro ao registrar movimentação.</Alert> : null}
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
          <Controller
            control={form.control}
            name="tipo"
            render={({ field }) => (
              <TextField {...field} select SelectProps={{ native: true }} label="Tipo">
                {MovimentacaoSchema.shape.tipo.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </TextField>
            )}
          />
          <Controller
            control={form.control}
            name="quantidade"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label="Quantidade"
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
              />
            )}
          />
          <Controller control={form.control} name="motivo" render={({ field }) => <TextField {...field} label="Motivo" />} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={registrar.isPending}>
          Cancelar
        </Button>
        <Button onClick={submit} variant="contained" disabled={registrar.isPending}>
          Registrar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

