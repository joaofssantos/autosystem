import { Stack, TextField } from '@mui/material';
import { Controller, type Control, type FieldValues } from 'react-hook-form';
import { z } from 'zod';

import { ValidadeKmSchema, ValidadeMesesSchema } from '@oficina/shared';

/** Campo vazio = sem validade (nulo). */
const vazioParaNulo = (v: unknown) => (v === '' || v === undefined || v === null ? null : Number(v));
export const ValidadeMesesForm = z.preprocess(vazioParaNulo, ValidadeMesesSchema);
export const ValidadeKmForm = z.preprocess(vazioParaNulo, ValidadeKmSchema);

/** Validade em meses e em km (W1-10): gera a preventiva quando o item é entregue na OS. */
export function ValidadeCampos<T extends FieldValues>({ control }: { control: Control<T> }) {
  const c = control as unknown as Control<FieldValues>;
  return (
    <Stack direction="row" spacing={2}>
      <Controller
        control={c}
        name="validadeMeses"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            value={field.value ?? ''}
            type="number"
            label="Validade (meses)"
            inputProps={{ 'data-testid': 'validade-meses', min: 1, max: 120 }}
            error={!!fieldState.error}
            helperText={fieldState.error?.message ?? 'Vazio = sem preventiva por data'}
            fullWidth
          />
        )}
      />
      <Controller
        control={c}
        name="validadeKm"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            value={field.value ?? ''}
            type="number"
            label="Validade (km)"
            inputProps={{ 'data-testid': 'validade-km', min: 1, max: 1000000 }}
            error={!!fieldState.error}
            helperText={fieldState.error?.message ?? 'Vazio = sem preventiva por km'}
            fullWidth
          />
        )}
      />
    </Stack>
  );
}
