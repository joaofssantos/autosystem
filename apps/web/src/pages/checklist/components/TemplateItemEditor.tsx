import { zodResolver } from '@hookform/resolvers/zod';
import { Add } from '@mui/icons-material';
import { Alert, Button, Stack, TextField } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { TemplateItemSchema, type TemplateItemInput } from '@oficina/shared';
import { adicionarTemplateItem } from '../../../services/checklist.service.js';

const FormSchema = TemplateItemSchema.extend({
  ordem: z.coerce.number().int().min(0),
});

type FormValues = z.input<typeof FormSchema>;

export function TemplateItemEditor(props: { templateId: string; onAdded: () => void }) {
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { categoria: '', descricao: '', tipo: 'SEMAFORO', obrigatorio: false, ordem: 0 },
  });

  const submit = form.handleSubmit(async (values) => {
    await adicionarTemplateItem(props.templateId, values as TemplateItemInput);
    form.reset({ categoria: '', descricao: '', tipo: 'SEMAFORO', obrigatorio: false, ordem: 0 });
    props.onAdded();
  });

  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
      <Controller control={form.control} name="categoria" render={({ field }) => <TextField {...field} size="small" label="Categoria" />} />
      <Controller control={form.control} name="descricao" render={({ field }) => <TextField {...field} size="small" label="Descrição" sx={{ flex: 1 }} />} />
      <Controller
        control={form.control}
        name="tipo"
        render={({ field }) => (
          <TextField {...field} size="small" select SelectProps={{ native: true }} label="Tipo" sx={{ minWidth: 140 }}>
            {TemplateItemSchema.shape.tipo.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </TextField>
        )}
      />
      <Button startIcon={<Add />} variant="contained" onClick={submit}>
        Adicionar
      </Button>
      {Object.keys(form.formState.errors).length ? <Alert severity="error">Dados inválidos</Alert> : null}
    </Stack>
  );
}

