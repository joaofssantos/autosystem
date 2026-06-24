import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowBack } from '@mui/icons-material';
import { Alert, Autocomplete, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { FuncionarioSchema, type FuncionarioInput } from '@oficina/shared';
import { useAtualizarFuncionario, useCriarFuncionario, useFuncionario } from '../../hooks/useFuncionarios.js';

const ESPECIALIDADES_SUGERIDAS = ['freios', 'motor', 'elétrica', 'suspensão', 'câmbio', 'ar-condicionado'];

export function FuncionarioFormPage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;

  const isEdit = Boolean(id);
  const funcionario = useFuncionario(id);
  const criar = useCriarFuncionario();
  const atualizar = useAtualizarFuncionario();

  const form = useForm<FuncionarioInput>({
    resolver: zodResolver(FuncionarioSchema),
    defaultValues: {
      nome: '',
      documento: '',
      email: '',
      telefone: '',
      especialidades: [],
      tipoComissao: 'PERCENTUAL',
      percentualComissao: 0.1,
      valorHora: 0,
      ativo: true,
    },
  });

  const busy = criar.isPending || atualizar.isPending;

  if (isEdit && funcionario.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (isEdit && (funcionario.isError || !funcionario.data)) return <Alert severity="error">Funcionário não encontrado.</Alert>;

  useEffect(() => {
    if (!isEdit) return;
    if (!funcionario.data) return;
    if (form.formState.isDirty) return;

    const f = funcionario.data.data;
    form.reset({
      nome: f.nome ?? '',
      documento: f.documento ?? '',
      email: f.email ?? '',
      telefone: f.telefone ?? '',
      especialidades: (f.especialidades ?? []) as string[],
      tipoComissao: f.tipoComissao ?? 'PERCENTUAL',
      percentualComissao: typeof f.percentualComissao === 'number' ? f.percentualComissao : undefined,
      valorHora: typeof f.valorHora === 'number' ? f.valorHora : undefined,
      ativo: f.ativo ?? true,
    });
  }, [form, funcionario.data, funcionario.dataUpdatedAt, isEdit]);

  return (
    <Box sx={{ maxWidth: 920 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/funcionarios')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900}>
          {isEdit ? 'Editar funcionário' : 'Novo funcionário'}
        </Typography>
      </Stack>

      {criar.isError || atualizar.isError ? <Alert severity="error">Erro ao salvar.</Alert> : null}

      <Stack spacing={2}>
        <Controller control={form.control} name="nome" render={({ field }) => <TextField label="Nome*" {...field} />} />
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="documento" render={({ field }) => <TextField label="Documento" {...field} fullWidth />} />
          <Controller control={form.control} name="telefone" render={({ field }) => <TextField label="Telefone" {...field} fullWidth />} />
        </Stack>
        <Controller control={form.control} name="email" render={({ field }) => <TextField label="Email" {...field} />} />

        <Controller
          control={form.control}
          name="especialidades"
          render={({ field }) => (
            <Autocomplete
              multiple
              freeSolo
              options={ESPECIALIDADES_SUGERIDAS}
              value={field.value ?? []}
              onChange={(_e, v) => field.onChange(v)}
              renderInput={(params2) => <TextField {...params2} label="Especialidades" />}
            />
          )}
        />

        <Controller
          control={form.control}
          name="tipoComissao"
          render={({ field }) => (
            <ToggleButtonGroup
              value={field.value}
              exclusive
              onChange={(_e, v) => (v ? field.onChange(v) : undefined)}
              size="small"
            >
              <ToggleButton value="PERCENTUAL">Percentual</ToggleButton>
              <ToggleButton value="VALOR_FIXO">Valor fixo</ToggleButton>
            </ToggleButtonGroup>
          )}
        />

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller
            control={form.control}
            name="percentualComissao"
            render={({ field }) => (
              <TextField
                label="Percentual comissão (0-1)"
                type="number"
                value={field.value ?? ''}
                onChange={(e) => field.onChange(e.target.value === '' ? undefined : Number(e.target.value))}
                fullWidth
              />
            )}
          />
          <Controller
            control={form.control}
            name="valorHora"
            render={({ field }) => (
              <TextField
                label="Valor hora"
                type="number"
                value={field.value ?? ''}
                onChange={(e) => field.onChange(e.target.value === '' ? undefined : Number(e.target.value))}
                fullWidth
              />
            )}
          />
        </Stack>

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={() => nav('/funcionarios')} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={busy}
            onClick={form.handleSubmit(async (data) => {
              if (isEdit && id) {
                await atualizar.mutateAsync({ id, data });
                nav(`/funcionarios/${id}`);
              } else {
                const res = await criar.mutateAsync(data);
                nav(`/funcionarios/${res.data.id}`);
              }
            })}
          >
            Salvar
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
