import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Divider, Stack, Step, StepLabel, Stepper, TextField, Typography } from '@mui/material';
import Autocomplete from '@mui/material/Autocomplete';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';

import { CriarOsSchema } from '@oficina/shared';
import { useCriarOs } from '../../hooks/useOs.js';
import { api } from '../../lib/api.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { buscarClientes, buscarVeiculos } from '../../services/os.service.js';
import { CamposCabecalhoOs } from './components/CamposCabecalhoOs.js';

type VagaOption = { id: string; codigo: string; nome: string; tipo: string };

async function listarVagas() {
  const res = await api.get<{ data: VagaOption[]; meta: unknown }>('/api/v1/patio/vagas', { params: { page: 1, pageSize: 100 } });
  return res.data.data;
}

const Steps = ['Cliente', 'Veículo', 'Dados'] as const;

const FormSchema = CriarOsSchema.extend({
  kmEntrada: z.coerce.number().int().min(0),
});

type FormValues = z.input<typeof FormSchema>;

export function OsNovaPage() {
  const navigate = useNavigate();
  const criar = useCriarOs();

  const [step, setStep] = useState(0);
  const [clienteSearch, setClienteSearch] = useState('');
  const [selectedCliente, setSelectedCliente] = useState<{ id: string; nome: string } | null>(null);
  const [selectedVeiculo, setSelectedVeiculo] = useState<{ id: string; placa: string; marca: string; modelo: string; anoModelo?: number | null; anoFabricacao?: number | null } | null>(null);

  const clientesQuery = useQuery({
    queryKey: ['os', 'clientes', clienteSearch],
    queryFn: () => buscarClientes({ search: clienteSearch }),
    enabled: clienteSearch.trim().length >= 2,
  });

  const veiculosQuery = useQuery({
    queryKey: ['os', 'veiculos', selectedCliente?.id],
    queryFn: () => buscarVeiculos({ clienteId: selectedCliente!.id }),
    enabled: Boolean(selectedCliente?.id),
  });

  const vagasQuery = useQuery({ queryKey: ['os', 'vagas'], queryFn: listarVagas });

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { clienteId: '', veiculoId: '', kmEntrada: 0, observacoes: '', descricaoCliente: '', previsaoEntrega: undefined, vagaId: undefined, funcionarioId: undefined, tipoOsId: null, prioridade: false, nivelTanque: null, controleInterno: '' },
  });

  const canNext = useMemo(() => {
    if (step === 0) return Boolean(selectedCliente);
    if (step === 1) return Boolean(selectedVeiculo);
    return true;
  }, [step, selectedCliente, selectedVeiculo]);

  const next = () => {
    if (!canNext) return;
    if (step === 0 && selectedCliente) {
      form.setValue('clienteId', selectedCliente.id);
      setStep(1);
      return;
    }
    if (step === 1 && selectedVeiculo) {
      form.setValue('veiculoId', selectedVeiculo.id);
      setStep(2);
      return;
    }
    setStep((s) => Math.min(s + 1, Steps.length - 1));
  };

  const back = () => setStep((s) => Math.max(s - 1, 0));

  const submit = form.handleSubmit(async (values) => {
    try {
      const res = await criar.mutateAsync(values);
      navigate(`/os/${res.data.id}`);
    } catch {
      // O erro (ex.: 422 de cliente bloqueado) é exibido pelo Alert via criar.error.
    }
  });

  return (
    <Box>
      <Typography variant="h5" fontWeight={900} sx={{ mb: 1 }}>
        Nova OS
      </Typography>

      <Stepper activeStep={step} sx={{ mb: 2 }}>
        {Steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {criar.isError ? (
        <Alert severity="error" sx={{ mb: 2 }} data-testid="os-criar-erro">
          {apiErrorMessage(criar.error, 'Erro ao criar OS.')}
        </Alert>
      ) : null}

      {step === 0 ? (
        <Stack spacing={2}>
          <Typography variant="subtitle1" fontWeight={800}>
            Selecionar cliente
          </Typography>
          <Autocomplete
            options={clientesQuery.data?.data ?? []}
            getOptionLabel={(o) => o.nome}
            filterOptions={(x) => x}
            loading={clientesQuery.isFetching}
            onInputChange={(_, v) => setClienteSearch(v)}
            onChange={(_, v) => setSelectedCliente(v ? { id: v.id, nome: v.nome } : null)}
            renderInput={(params) => <TextField {...params} label="Buscar cliente (nome)" />}
          />
          {clientesQuery.isError ? <Alert severity="warning">Não foi possível carregar clientes.</Alert> : null}
        </Stack>
      ) : null}

      {step === 1 ? (
        <Stack spacing={2}>
          <Typography variant="subtitle1" fontWeight={800}>
            Selecionar veículo
          </Typography>
          {veiculosQuery.isError ? <Alert severity="warning">Não foi possível carregar veículos.</Alert> : null}
          <Stack spacing={1.5}>
            {(veiculosQuery.data?.data ?? []).map((v) => {
              const selected = selectedVeiculo?.id === v.id;
              return (
                <Card key={v.id} variant="outlined" sx={{ borderRadius: 3, borderColor: selected ? 'primary.main' : 'divider' }}>
                  <CardActionArea onClick={() => setSelectedVeiculo(v)}>
                    <CardContent>
                      <Typography fontWeight={900}>
                        {v.placa} — {v.marca} {v.modelo}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Ano: {v.anoModelo ?? v.anoFabricacao ?? '—'}
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              );
            })}
          </Stack>
        </Stack>
      ) : null}

      {step === 2 ? (
        <Stack spacing={2}>
          <Typography variant="subtitle1" fontWeight={800}>
            Dados da OS
          </Typography>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
            <Controller
              control={form.control}
              name="kmEntrada"
              render={({ field, fieldState }) => (
                <TextField {...field} type="number" label="KM entrada" error={!!fieldState.error} helperText={fieldState.error?.message} />
              )}
            />
            <Controller control={form.control} name="previsaoEntrega" render={({ field }) => <TextField {...field} label="Previsão (ISO)" placeholder="2026-05-05T12:00:00.000Z" />} />
          </Stack>
          <Controller control={form.control} name="descricaoCliente" render={({ field }) => <TextField {...field} label="Descrição do cliente" multiline minRows={2} />} />
          <Controller control={form.control} name="observacoes" render={({ field }) => <TextField {...field} label="Observações" multiline minRows={2} />} />
          <Divider />
          <Typography variant="subtitle2" fontWeight={800}>
            Classificação e entrada
          </Typography>
          <CamposCabecalhoOs
            value={{
              tipoOsId: form.watch('tipoOsId') ?? null,
              prioridade: form.watch('prioridade') ?? false,
              nivelTanque: form.watch('nivelTanque') ?? null,
              controleInterno: form.watch('controleInterno') ?? '',
            }}
            onChange={(v) => {
              form.setValue('tipoOsId', v.tipoOsId);
              form.setValue('prioridade', v.prioridade);
              form.setValue('nivelTanque', v.nivelTanque);
              form.setValue('controleInterno', v.controleInterno);
            }}
          />
          <Divider />
          <Typography variant="subtitle2" fontWeight={800}>
            Alocar vaga (opcional)
          </Typography>
          <Controller
            control={form.control}
            name="vagaId"
            render={({ field }) => (
              <TextField {...field} select SelectProps={{ native: true }} label="Vaga" sx={{ maxWidth: 420 }}>
                <option value="">—</option>
                {(vagasQuery.data ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.codigo} · {v.nome}
                  </option>
                ))}
              </TextField>
            )}
          />
          {vagasQuery.isError ? <Alert severity="warning">Não foi possível carregar vagas.</Alert> : null}
        </Stack>
      ) : null}

      <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
        <Button variant="outlined" onClick={back} disabled={step === 0 || criar.isPending}>
          Voltar
        </Button>
        <Box sx={{ flex: 1 }} />
        {step < 2 ? (
          <Button variant="contained" onClick={next} disabled={!canNext}>
            Próximo
          </Button>
        ) : (
          <Button variant="contained" onClick={submit} disabled={criar.isPending}>
            Criar OS
          </Button>
        )}
      </Stack>
    </Box>
  );
}

