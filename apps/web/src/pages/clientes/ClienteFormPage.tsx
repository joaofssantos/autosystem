import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowBack } from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { DatePicker } from '@mui/x-date-pickers';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';

import { ClienteSchema, type ClienteInput } from '@oficina/shared';
import { apiErrorMessage } from '../../lib/errors.js';
import { resolveRole } from '../../lib/permissions.js';
import { useAtualizarCliente, useCliente, useCriarCliente } from '../../hooks/useClientes.js';

function toIsoDate(value: Date | null): string | undefined {
  if (!value) return undefined;
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString();
}

function fromIso(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function ClienteFormPage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;

  const isEdit = Boolean(id);
  const cliente = useCliente(id);
  const criar = useCriarCliente();
  const atualizar = useAtualizarCliente();

  const form = useForm<ClienteInput>({
    resolver: zodResolver(ClienteSchema),
    defaultValues: {
      tipo: 'PF',
      nome: '',
      documento: '',
      email: '',
      telefone: '',
      whatsapp: '',
      dataNascimento: undefined,
      endereco: { logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '' },
      observacoes: '',
      ativo: true,
      bloqueioInadimplencia: false,
      limiteInadimplencia: 0,
      limiteDescontoPecas: null,
      limiteDescontoServicos: null,
    },
  });

  // Controlado: `defaultExpanded` só vale na montagem, antes do reset com os dados do cliente.
  const [financeiroAberto, setFinanceiroAberto] = useState(false);

  const busy = criar.isPending || atualizar.isPending;
  // Mesma regra da API: só dono e gerente mudam o limite de desconto do cliente.
  const podeLimitar = ['owner', 'manager'].includes(resolveRole());

  // O reset precisa rodar em efeito: fazê-lo durante o render (com `watch` na tela) gera loop de re-render.
  const dadosCliente = cliente.data?.data;
  const resetFeitoPara = useRef<string | null>(null);
  useEffect(() => {
    if (!isEdit || !dadosCliente || resetFeitoPara.current === dadosCliente.id) return;
    resetFeitoPara.current = dadosCliente.id; // não sobrescreve a edição em refetch (ex.: foco da janela)
    const c = dadosCliente as any;
    const limite = (v: unknown) => (v == null ? null : Number(v));
    if (c.bloqueioInadimplencia || c.limiteDescontoPecas != null || c.limiteDescontoServicos != null) setFinanceiroAberto(true);
    form.reset({
      tipo: c.tipo,
      nome: c.nome ?? '',
      documento: c.documento ?? '',
      email: c.email ?? '',
      telefone: c.telefone ?? '',
      whatsapp: c.whatsapp ?? '',
      dataNascimento: c.dataNascimento ? new Date(c.dataNascimento).toISOString() : undefined,
      endereco: (c.endereco ?? undefined) as any,
      observacoes: c.observacoes ?? '',
      ativo: c.ativo ?? true,
      bloqueioInadimplencia: c.bloqueioInadimplencia ?? false,
      limiteInadimplencia: Number(c.limiteInadimplencia ?? 0),
      limiteDescontoPecas: limite(c.limiteDescontoPecas),
      limiteDescontoServicos: limite(c.limiteDescontoServicos),
    });
  }, [isEdit, dadosCliente, form]);

  if (isEdit && cliente.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (isEdit && (cliente.isError || !cliente.data)) return <Alert severity="error">Cliente não encontrado.</Alert>;

  return (
    <Box sx={{ maxWidth: 920 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/clientes')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900}>
          {isEdit ? 'Editar cliente' : 'Novo cliente'}
        </Typography>
      </Stack>

      {criar.isError || atualizar.isError ? (
        <Alert severity="error">{apiErrorMessage(criar.error ?? atualizar.error, 'Erro ao salvar.')}</Alert>
      ) : null}

      <Stack spacing={2}>
        <Controller
          control={form.control}
          name="tipo"
          render={({ field }) => (
            <ToggleButtonGroup
              value={field.value}
              exclusive
              onChange={(_e, v) => (v ? field.onChange(v) : undefined)}
              size="small"
            >
              <ToggleButton value="PF">PF</ToggleButton>
              <ToggleButton value="PJ">PJ</ToggleButton>
            </ToggleButtonGroup>
          )}
        />

        <Controller
          control={form.control}
          name="nome"
          render={({ field }) => (
            <TextField
              label="Nome*"
              {...field}
              error={Boolean(form.formState.errors.nome)}
              helperText={form.formState.errors.nome?.message}
            />
          )}
        />
        <Controller control={form.control} name="documento" render={({ field }) => <TextField label="Documento" {...field} />} />

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Controller control={form.control} name="email" render={({ field }) => <TextField label="Email" {...field} fullWidth />} />
          <Controller control={form.control} name="telefone" render={({ field }) => <TextField label="Telefone" {...field} fullWidth />} />
          <Controller control={form.control} name="whatsapp" render={({ field }) => <TextField label="WhatsApp" {...field} fullWidth />} />
        </Stack>

        <Controller
          control={form.control}
          name="dataNascimento"
          render={({ field }) => (
            <DatePicker
              label="Data de nascimento"
              value={fromIso(field.value)}
              onChange={(d) => field.onChange(toIsoDate(d))}
              slotProps={{ textField: { fullWidth: true } }}
            />
          )}
        />

        <Accordion>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>Endereço</AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              <Controller
                control={form.control}
                name="endereco.logradouro"
                render={({ field }) => <TextField label="Logradouro" {...field} />}
              />
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                <Controller control={form.control} name="endereco.numero" render={({ field }) => <TextField label="Número" {...field} fullWidth />} />
                <Controller control={form.control} name="endereco.bairro" render={({ field }) => <TextField label="Bairro" {...field} fullWidth />} />
              </Stack>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                <Controller control={form.control} name="endereco.cidade" render={({ field }) => <TextField label="Cidade" {...field} fullWidth />} />
                <Controller control={form.control} name="endereco.uf" render={({ field }) => <TextField label="UF" {...field} fullWidth />} />
                <Controller control={form.control} name="endereco.cep" render={({ field }) => <TextField label="CEP" {...field} fullWidth />} />
              </Stack>
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Accordion expanded={financeiroAberto} onChange={(_, aberto) => setFinanceiroAberto(aberto)} data-testid="cliente-financeiro">
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>Financeiro</AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              <Controller
                control={form.control}
                name="bloqueioInadimplencia"
                render={({ field }) => (
                  <FormControlLabel
                    control={
                      <Switch
                        checked={Boolean(field.value)}
                        onChange={(e) => field.onChange(e.target.checked)}
                        inputProps={{ 'aria-label': 'Bloquear nova OS por inadimplência', 'data-testid': 'cliente-bloqueio' } as React.InputHTMLAttributes<HTMLInputElement>}
                      />
                    }
                    label="Bloquear nova OS por inadimplência"
                  />
                )}
              />
              <Controller
                control={form.control}
                name="limiteInadimplencia"
                render={({ field, fieldState }) => (
                  <TextField
                    label="Limite de atraso tolerado (R$)"
                    type="number"
                    value={field.value ?? 0}
                    onChange={(e) => field.onChange(e.target.value === '' ? undefined : Number(e.target.value))}
                    disabled={!form.watch('bloqueioInadimplencia')}
                    error={Boolean(fieldState.error)}
                    helperText={fieldState.error?.message ?? 'Com o bloqueio ligado, só é possível abrir OS se o valor em atraso não passar deste limite (0 = qualquer atraso bloqueia).'}
                    inputProps={{ min: 0, step: '0.01', 'data-testid': 'cliente-limite' }}
                  />
                )}
              />
              {(
                [
                  ['limiteDescontoPecas', 'Limite de desconto em peças (%)'],
                  ['limiteDescontoServicos', 'Limite de desconto em serviços (%)'],
                ] as const
              ).map(([nome, label]) => (
                <Controller
                  key={nome}
                  control={form.control}
                  name={nome}
                  render={({ field, fieldState }) => (
                    <TextField
                      label={label}
                      type="number"
                      disabled={!podeLimitar}
                      value={field.value ?? ''}
                      onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                      error={Boolean(fieldState.error)}
                      helperText={
                        fieldState.error?.message ??
                        (podeLimitar ? 'Vazio = sem limite para este cliente.' : 'Só o dono ou o gerente alteram este limite.')
                      }
                      inputProps={{ min: 0, max: 100, step: '0.01' }}
                    />
                  )}
                />
              ))}
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Controller
          control={form.control}
          name="observacoes"
          render={({ field }) => <TextField label="Observações" {...field} multiline minRows={3} />}
        />

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={() => nav('/clientes')} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={busy}
            onClick={form.handleSubmit(async (data) => {
              if (isEdit && id) {
                await atualizar.mutateAsync({ id, data });
                nav(`/clientes/${id}`);
              } else {
                const res = await criar.mutateAsync(data);
                nav(`/clientes/${res.data.id}`);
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

