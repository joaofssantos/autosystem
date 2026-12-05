import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowBack } from '@mui/icons-material';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { VeiculoSchema, type VeiculoInput } from '@oficina/shared';
import { ClienteSearch, type ClienteOption } from '../../components/ClienteSearch.js';
import { useAtualizarVeiculo, useCriarVeiculo, useVeiculo } from '../../hooks/useVeiculos.js';

export function VeiculoFormPage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;

  const isEdit = Boolean(id);
  const veiculo = useVeiculo(id);
  const criar = useCriarVeiculo();
  const atualizar = useAtualizarVeiculo();
  const [clienteOption, setClienteOption] = useState<ClienteOption | null>(null);

  const form = useForm<VeiculoInput>({
    resolver: zodResolver(VeiculoSchema),
    defaultValues: {
      clienteId: '',
      placa: '',
      marca: '',
      modelo: '',
      ano: new Date().getFullYear(),
      cor: '',
      km: 0,
      combustivel: '',
      chassi: '',
      renavam: '',
    },
  });

  const busy = criar.isPending || atualizar.isPending;

  if (isEdit && veiculo.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (isEdit && (veiculo.isError || !veiculo.data)) return <Alert severity="error">Veículo não encontrado.</Alert>;

  useEffect(() => {
    if (!isEdit) return;
    if (!veiculo.data) return;
    if (form.formState.isDirty) return;

    const v = veiculo.data.data;
    if (v.cliente && !clienteOption) {
      setClienteOption({ id: v.cliente.id, nome: v.cliente.nome });
    }
    form.reset({
      clienteId: v.clienteId,
      placa: v.placa ?? '',
      marca: v.marca ?? '',
      modelo: v.modelo ?? '',
      ano: v.ano ?? new Date().getFullYear(),
      cor: v.cor ?? '',
      km: v.km ?? 0,
      combustivel: v.combustivel ?? '',
      chassi: v.chassi ?? '',
      renavam: v.renavam ?? '',
    });
  }, [clienteOption, form, isEdit, veiculo.data, veiculo.dataUpdatedAt]);

  return (
    <Box sx={{ maxWidth: 920 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/veiculos')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900}>
          {isEdit ? 'Editar veículo' : 'Novo veículo'}
        </Typography>
      </Stack>

      {criar.isError || atualizar.isError ? <Alert severity="error">Erro ao salvar.</Alert> : null}

      <Stack spacing={2}>
        <Controller
          control={form.control}
          name="clienteId"
          render={({ field }) => (
            <ClienteSearch
              label="Cliente*"
              value={clienteOption}
              onChange={(opt) => {
                setClienteOption(opt);
                field.onChange(opt?.id ?? '');
              }}
            />
          )}
        />

        <Controller
          control={form.control}
          name="placa"
          render={({ field }) => (
            <TextField
              label="Placa*"
              {...field}
              onChange={(e) => field.onChange(e.target.value.toUpperCase())}
              inputProps={{ style: { textTransform: 'uppercase' } }}
              error={Boolean(form.formState.errors.placa)}
              helperText={form.formState.errors.placa?.message ?? 'Formato: ABC1234 ou ABC1D23'}
            />
          )}
        />

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="marca" render={({ field }) => <TextField label="Marca*" {...field} fullWidth />} />
          <Controller control={form.control} name="modelo" render={({ field }) => <TextField label="Modelo*" {...field} fullWidth />} />
          <Controller
            control={form.control}
            name="ano"
            render={({ field }) => (
              <TextField
                label="Ano*"
                type="number"
                value={field.value}
                onChange={(e) => field.onChange(Number(e.target.value))}
                fullWidth
              />
            )}
          />
        </Stack>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="cor" render={({ field }) => <TextField label="Cor" {...field} fullWidth />} />
          <Controller
            control={form.control}
            name="km"
            render={({ field }) => (
              <TextField label="KM" type="number" value={field.value} onChange={(e) => field.onChange(Number(e.target.value))} fullWidth />
            )}
          />
          <Controller control={form.control} name="combustivel" render={({ field }) => <TextField label="Combustível" {...field} fullWidth />} />
        </Stack>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="chassi" render={({ field }) => <TextField label="Chassi" {...field} fullWidth />} />
          <Controller control={form.control} name="renavam" render={({ field }) => <TextField label="Renavam" {...field} fullWidth />} />
        </Stack>

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={() => nav('/veiculos')} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={busy}
            onClick={form.handleSubmit(async (data) => {
              if (isEdit && id) {
                await atualizar.mutateAsync({ id, data });
                nav(`/veiculos/${id}`);
              } else {
                const res = await criar.mutateAsync(data);
                nav(`/veiculos/${res.data.id}`);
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
