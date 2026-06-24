import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowBack } from '@mui/icons-material';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { FornecedorSchema, type FornecedorInput } from '@oficina/shared';
import { useAtualizarFornecedor, useCriarFornecedor, useFornecedor } from '../../hooks/useFornecedores.js';

export function FornecedorFormPage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;

  const isEdit = Boolean(id);
  const fornecedor = useFornecedor(id);
  const criar = useCriarFornecedor();
  const atualizar = useAtualizarFornecedor();

  const form = useForm<FornecedorInput>({
    resolver: zodResolver(FornecedorSchema),
    defaultValues: { nome: '', documento: '', email: '', telefone: '', contato: '', ativo: true },
  });

  const busy = criar.isPending || atualizar.isPending;

  if (isEdit && fornecedor.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (isEdit && (fornecedor.isError || !fornecedor.data)) return <Alert severity="error">Fornecedor não encontrado.</Alert>;

  useEffect(() => {
    if (!isEdit) return;
    if (!fornecedor.data) return;
    if (form.formState.isDirty) return;

    const f = fornecedor.data.data;
    form.reset({
      nome: f.nome ?? '',
      documento: f.documento ?? '',
      email: f.email ?? '',
      telefone: f.telefone ?? '',
      contato: f.contato ?? '',
      ativo: f.ativo ?? true,
    });
  }, [form, fornecedor.data, fornecedor.dataUpdatedAt, isEdit]);

  return (
    <Box sx={{ maxWidth: 920 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/fornecedores')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900}>
          {isEdit ? 'Editar fornecedor' : 'Novo fornecedor'}
        </Typography>
      </Stack>

      {criar.isError || atualizar.isError ? <Alert severity="error">Erro ao salvar.</Alert> : null}

      <Stack spacing={2}>
        <Controller control={form.control} name="nome" render={({ field }) => <TextField label="Nome*" {...field} />} />
        <Controller control={form.control} name="documento" render={({ field }) => <TextField label="Documento" {...field} />} />
        <Controller control={form.control} name="email" render={({ field }) => <TextField label="Email" {...field} />} />
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="telefone" render={({ field }) => <TextField label="Telefone" {...field} fullWidth />} />
          <Controller control={form.control} name="contato" render={({ field }) => <TextField label="Contato" {...field} fullWidth />} />
        </Stack>

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={() => nav('/fornecedores')} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={busy}
            onClick={form.handleSubmit(async (data) => {
              if (isEdit && id) {
                await atualizar.mutateAsync({ id, data });
                nav('/fornecedores');
              } else {
                await criar.mutateAsync(data);
                nav('/fornecedores');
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
