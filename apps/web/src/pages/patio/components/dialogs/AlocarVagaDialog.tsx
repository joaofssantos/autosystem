import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAlocar } from '../../../../hooks/usePatio.js';

const FormSchema = z.object({
  ordemServicoId: z.string().uuid(),
  funcionarioId: z.string().uuid().optional().or(z.literal('')),
});

type FormValues = z.infer<typeof FormSchema>;

export function AlocarVagaDialog(props: { open: boolean; onClose: () => void; vagaId: string }) {
  const { open, onClose, vagaId } = props;
  const alocar = useAlocar();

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

