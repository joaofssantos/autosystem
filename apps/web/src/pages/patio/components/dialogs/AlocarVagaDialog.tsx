import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAlocar } from '../../../../hooks/usePatio.js';
import { listarOs } from '../../../../services/os.service.js';

const FormSchema = z.object({
  ordemServicoId: z.string().uuid(),
  funcionarioId: z.string().uuid().optional().or(z.literal('')),
});

type FormValues = z.infer<typeof FormSchema>;

export function AlocarVagaDialog(props: { open: boolean; onClose: () => void; vagaId: string }) {
  const { open, onClose, vagaId } = props;
  const alocar = useAlocar();

  // W3-B: fila de OS sem vaga (a API já devolve as prioritárias primeiro).
  const fila = useQuery({ queryKey: ['os', 'fila-sem-vaga'], queryFn: () => listarOs({ page: 1, pageSize: 50, semVaga: true }), enabled: open });

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { ordemServicoId: '', funcionarioId: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    await alocar.mutateAsync({
      vagaId,
      ordemServicoId: values.ordemServicoId,
      funcionarioId: values.funcionarioId ? values.funcionarioId : undefined,
    });
    form.reset();
    onClose();
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Alocar vaga</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {alocar.isError ? <Alert severity="error">Erro ao alocar vaga.</Alert> : null}

          <Autocomplete
            options={fila.data?.data ?? []}
            loading={fila.isLoading}
            getOptionLabel={(o) => `${o.prioridade ? '★ Prioritária · ' : ''}${o.numero} · ${o.veiculo?.placa ?? ''} · ${o.cliente?.nome ?? ''}`}
            onChange={(_, o) => form.setValue('ordemServicoId', o?.id ?? '', { shouldValidate: true })}
            noOptionsText="Nenhuma OS aguardando vaga"
            renderInput={(params) => <TextField {...params} label="Fila de OS sem vaga (prioritárias primeiro)" inputProps={{ ...params.inputProps, 'data-testid': 'alocar-fila' }} />}
          />

          <Controller
            control={form.control}
            name="ordemServicoId"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                label="OS (UUID)"
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
                fullWidth
              />
            )}
          />

          <Controller
            control={form.control}
            name="funcionarioId"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                label="Funcionário (UUID) — opcional"
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
                fullWidth
              />
            )}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={alocar.isPending}>
          Cancelar
        </Button>
        <Button onClick={onSubmit} variant="contained" disabled={alocar.isPending}>
          Alocar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

