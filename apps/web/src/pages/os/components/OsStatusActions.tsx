import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useMemo, useState } from 'react';

import type { StatusOs } from '../../../services/os.service.js';
import { useTransitarStatus } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';

const TransitarSchema = z.object({
  novoStatus: z.enum([
    'AGUARDANDO_APROVACAO',
    'APROVADA',
    'EM_EXECUCAO',
    'AGUARDANDO_PECA',
    'PRONTA',
    'ENTREGUE',
    'CANCELADA',
  ]),
  motivo: z.string().optional(),
  kmSaida: z.coerce.number().int().min(0).optional(),
});

type FormValues = z.input<typeof TransitarSchema>;

const transicoes: Record<StatusOs, Array<FormValues['novoStatus']>> = {
  ABERTA: ['AGUARDANDO_APROVACAO', 'APROVADA', 'EM_EXECUCAO', 'CANCELADA'],
  AGUARDANDO_APROVACAO: ['APROVADA', 'CANCELADA'],
  APROVADA: ['EM_EXECUCAO', 'CANCELADA'],
  EM_EXECUCAO: ['AGUARDANDO_PECA', 'PRONTA', 'CANCELADA'],
  AGUARDANDO_PECA: ['EM_EXECUCAO', 'CANCELADA'],
  PRONTA: ['ENTREGUE', 'CANCELADA'],
  ENTREGUE: [],
  CANCELADA: [],
};

function getLabel(s: FormValues['novoStatus']) {
  if (s === 'AGUARDANDO_APROVACAO') return 'Enviar orçamento';
  if (s === 'APROVADA') return 'Aprovar';
  if (s === 'EM_EXECUCAO') return 'Iniciar';
  if (s === 'AGUARDANDO_PECA') return 'Aguardar peça';
  if (s === 'PRONTA') return 'Marcar pronta';
  if (s === 'ENTREGUE') return 'Entregar';
  return 'Cancelar';
}

export function OsStatusActions(props: { osId: string; status: StatusOs }) {
  const allowed = useMemo(() => transicoes[props.status], [props.status]);
  const [open, setOpen] = useState(false);
  const transitar = useTransitarStatus();

  const form = useForm<FormValues>({
    resolver: zodResolver(TransitarSchema),
    defaultValues: { novoStatus: 'APROVADA', motivo: '', kmSaida: undefined },
  });

  const submit = form.handleSubmit(async (values) => {
    if (values.novoStatus === 'ENTREGUE' && typeof values.kmSaida !== 'number') return;
    await transitar.mutateAsync({ osId: props.osId, data: values });
    setOpen(false);
  });

  if (!allowed.length) return null;

  return (
    <>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {allowed.map((s) => (
          <Button
            key={s}
            size="small"
            variant={s === 'CANCELADA' ? 'outlined' : 'contained'}
            color={s === 'CANCELADA' ? 'error' : 'primary'}
            onClick={() => {
              transitar.reset();
              form.reset({ novoStatus: s, motivo: '', kmSaida: undefined });
              setOpen(true);
            }}
          >
            {getLabel(s)}
          </Button>
        ))}
      </Stack>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Transitar status</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {transitar.isError ? <Alert severity="error">{apiErrorMessage(transitar.error, 'Erro ao transitar status.')}</Alert> : null}
            <Controller
              control={form.control}
              name="novoStatus"
              render={({ field }) => (
                <TextField {...field} label="Novo status" disabled select SelectProps={{ native: true }}>
                  {allowed.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </TextField>
              )}
            />
            <Controller control={form.control} name="motivo" render={({ field }) => <TextField {...field} label="Motivo (opcional)" />} />
            {form.watch('novoStatus') === 'ENTREGUE' ? (
              <Controller
                control={form.control}
                name="kmSaida"
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    type="number"
                    label="KM de saída"
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message ?? 'Obrigatório para entrega'}
                  />
                )}
              />
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={transitar.isPending}>
            Cancelar
          </Button>
          <Button onClick={submit} variant="contained" disabled={transitar.isPending}>
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

