import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Box, Button, Card, CardContent, Divider, Stack, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useEffect } from 'react';

import type { OsDetalhe } from '../../../services/os.service.js';
import { useAtualizarOs } from '../../../hooks/useOs.js';
import { textoLimite, useLimitesDaOs } from '../../../hooks/useLimites.js';
import { apiErrorMessage } from '../../../lib/errors.js';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const Schema = z.object({
  desconto: z.coerce.number().min(0).max(1),
});

type FormValues = z.input<typeof Schema>;

export function OsResumoFinanceiro(props: { os: OsDetalhe }) {
  const atualizar = useAtualizarOs();
  const limites = useLimitesDaOs(props.os.id).data?.data;
  const form = useForm<FormValues>({ resolver: zodResolver(Schema), defaultValues: { desconto: toNumber(props.os.desconto ?? 0) } });

  useEffect(() => {
    form.reset({ desconto: toNumber(props.os.desconto ?? 0) });
  }, [props.os.desconto, form]);

  const submit = form.handleSubmit(async (values) => {
    atualizar.mutate({ id: props.os.id, data: { desconto: Number(values.desconto) } });
  });

  const totalPecas = toNumber(props.os.totalPecas);
  const totalMaoObra = toNumber(props.os.totalMaoObra);
  const total = toNumber(props.os.total);

  return (
    <Card sx={{ position: { md: 'sticky' }, top: { md: 92 }, borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
          Resumo
        </Typography>
        <Stack spacing={1}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="body2" color="text.secondary">
              Peças
            </Typography>
            <Typography fontWeight={700}>R$ {totalPecas.toFixed(2)}</Typography>
          </Stack>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="body2" color="text.secondary">
              Mão de obra
            </Typography>
            <Typography fontWeight={700}>R$ {totalMaoObra.toFixed(2)}</Typography>
          </Stack>
          <Divider />
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="body2" color="text.secondary">
              Total
            </Typography>
            <Typography fontWeight={900} data-testid="os-resumo-total">
              R$ {total.toFixed(2)}
            </Typography>
          </Stack>
        </Stack>

        <Box sx={{ mt: 2 }}>
          {atualizar.isError ? <Alert severity="error" sx={{ mb: 1 }}>
              {apiErrorMessage(atualizar.error, 'Erro ao atualizar desconto.')}
            </Alert> : null}
          <Controller
            control={form.control}
            name="desconto"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                size="small"
                type="number"
                label="Desconto global (0–1)"
                error={!!fieldState.error}
                helperText={fieldState.error?.message ?? textoLimite(limites?.geral)}
              />
            )}
          />
          <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
            <Button onClick={submit} variant="contained" disabled={atualizar.isPending}>
              Salvar
            </Button>
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
}

