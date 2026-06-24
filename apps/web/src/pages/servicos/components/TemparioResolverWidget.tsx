import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Box, Button, Chip, Divider, Stack, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { ResolverTemparioQuerySchema } from '@oficina/shared';
import { useResolverTempario, useServicos } from '../../../hooks/useServicos.js';

const FormSchema = ResolverTemparioQuerySchema.extend({
  ano: z.coerce.number().int().optional(),
});

type FormValues = z.input<typeof FormSchema>;

function FonteChip(props: { fonte: 'exato' | 'modelo' | 'generico' | null }) {
  if (!props.fonte) return <Chip size="small" label="Manual" variant="outlined" />;
  const label = props.fonte === 'exato' ? 'Exato' : props.fonte === 'modelo' ? 'Modelo' : 'Genérico';
  const color = props.fonte === 'exato' ? 'success' : props.fonte === 'modelo' ? 'info' : 'warning';
  return <Chip size="small" label={label} color={color} variant="outlined" />;
}

export function TemparioResolverWidget() {
  const servicosQuery = useServicos({ page: 1, pageSize: 200, ativo: true });
  const servicos = servicosQuery.data?.data ?? [];

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { tipoServicoId: '', marca: '', modelo: '', ano: undefined },
  });

  const values = form.watch();
  const resolverParams =
    values.tipoServicoId && values.tipoServicoId.length > 0
      ? {
          tipoServicoId: values.tipoServicoId,
          marca: values.marca ? values.marca : undefined,
          modelo: values.modelo ? values.modelo : undefined,
          ano: values.ano,
        }
      : undefined;

  const resolverQuery = useResolverTempario(resolverParams);

  return (
    <Box sx={{ p: 2, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 2 }}>
      <Stack spacing={1.5}>
        <Typography variant="subtitle1" fontWeight={800}>
          Resolver tempário
        </Typography>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
          <Controller
            control={form.control}
            name="tipoServicoId"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                size="small"
                select
                SelectProps={{ native: true }}
                label="Serviço"
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
                sx={{ minWidth: 260, flex: 1 }}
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
          <Controller control={form.control} name="marca" render={({ field }) => <TextField {...field} size="small" label="Marca" />} />
          <Controller control={form.control} name="modelo" render={({ field }) => <TextField {...field} size="small" label="Modelo" />} />
          <Controller control={form.control} name="ano" render={({ field }) => <TextField {...field} size="small" type="number" label="Ano" />} />
          <Button
            variant="contained"
            onClick={() => resolverQuery.refetch()}
            disabled={!resolverParams || resolverQuery.isFetching}
          >
            Consultar
          </Button>
        </Stack>

        {servicosQuery.isError ? <Alert severity="warning">Não foi possível carregar serviços.</Alert> : null}
        {resolverQuery.isError ? <Alert severity="error">Erro ao resolver tempário.</Alert> : null}

        <Divider />

        <Stack direction="row" spacing={1.5} alignItems="center">
          <Typography variant="body2" color="text.secondary">
            Tempo:
          </Typography>
          <Typography variant="h6" fontWeight={900}>
            {resolverQuery.data?.data.tempoHoras ?? '—'} h
          </Typography>
          <FonteChip fonte={resolverQuery.data?.data.fonte ?? null} />
        </Stack>
      </Stack>
    </Box>
  );
}

