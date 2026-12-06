import { Visibility, VisibilityOff } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';

import { useAtualizarConfig, useConfiguracao, useTestarWhatsapp } from '../../hooks/useConfiguracao.js';
import { FinanceiroConfigPanel } from './components/FinanceiroConfigPanel.js';
import { useCan } from '../../lib/permissions.js';
import { IntegracaoStatus } from './components/IntegracaoStatus.js';
import { LogoUploader } from './components/LogoUploader.js';
import { MetodoPrecoSection } from './components/MetodoPrecoSection.js';
import { AliquotasConfigSection } from './components/AliquotasConfigSection.js';
import { IndicadoresConfigSection } from './components/IndicadoresConfigSection.js';
import { LimitesDescontoSection } from './components/LimitesDescontoSection.js';
import { TemplateEditor } from './components/TemplateEditor.js';
import { TiposOsSection } from './components/TiposOsSection.js';

const ConfigSchema = z.object({
  nomeOficina: z.string().min(1),
  cnpj: z.string().optional(),
  ie: z.string().optional(),
  im: z.string().optional(),
  telefone: z.string().optional(),
  email: z.string().optional(),
  site: z.string().optional(),
  logoUrl: z.string().optional(),
  textoGarantia: z.string().optional(),
  valorHoraPadrao: z.coerce.number().nonnegative().optional(),
  diasGarantia: z.coerce.number().int().positive().optional(),
  osNumeroInicial: z.coerce.number().int().positive().optional(),
  whatsappProvider: z.enum(['evolution', 'twilio']).optional(),
  whatsappApiUrl: z.string().optional(),
  whatsappApiKey: z.string().optional(),
  whatsappNumero: z.string().optional(),
  placaApiUrl: z.string().optional(),
  placaApiKey: z.string().optional(),
  msgOrcamento: z.string().optional(),
  msgOsEntregue: z.string().optional(),
  msgLembreteRevisao: z.string().optional(),
});

type FormValues = z.infer<typeof ConfigSchema>;
type TabKey = 'oficina' | 'operacional' | 'tipos-os' | 'financeiro' | 'integracoes' | 'mensagens';

function TabPanel(props: { value: TabKey; tab: TabKey; children: React.ReactNode }) {
  if (props.value !== props.tab) return null;
  return <Box sx={{ pt: 2 }}>{props.children}</Box>;
}

export function ConfiguracoesPage() {
  const q = useConfiguracao();
  const canFinanceiro = useCan('financeiro:read');
  const canConfig = useCan('config:write');
  const canIndicadores = useCan('config:indicadores');
  const salvar = useAtualizarConfig();
  const testar = useTestarWhatsapp();

  const [tab, setTab] = useState<TabKey>(() => {
    const aba = new URLSearchParams(window.location.search).get('aba');
    return aba === 'operacional' || aba === 'financeiro' || aba === 'tipos-os' ? aba : 'oficina';
  });
  const [showWhatsKey, setShowWhatsKey] = useState(false);
  const [showPlacaKey, setShowPlacaKey] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(ConfigSchema),
    defaultValues: {
      nomeOficina: 'Oficina',
      whatsappProvider: 'evolution',
      textoGarantia: 'Garantia de 90 dias para peças e serviços',
      diasGarantia: 90,
      osNumeroInicial: 1,
    },
  });

  // Ler dirtyFields assina o proxy do react-hook-form; sem isso o keepDirtyValues abaixo não sabe o que preservar.
  void form.formState.dirtyFields;

  useEffect(() => {
    if (!q.data?.data) return;
    const c = q.data.data;
    form.reset({
      nomeOficina: c.nomeOficina ?? 'Oficina',
      cnpj: c.cnpj ?? undefined,
      ie: (c as any).ie ?? undefined,
      im: (c as any).im ?? undefined,
      telefone: c.telefone ?? undefined,
      email: c.email ?? undefined,
      site: (c as any).site ?? undefined,
      logoUrl: c.logoUrl ?? undefined,
      textoGarantia: (c as any).textoGarantia ?? undefined,
      valorHoraPadrao: c.valorHoraPadrao ? Number(c.valorHoraPadrao) : undefined,
      diasGarantia: (c as any).diasGarantia ?? undefined,
      osNumeroInicial: (c as any).osNumeroInicial ?? undefined,
      whatsappProvider: (c as any).whatsappProvider ?? 'evolution',
      whatsappApiUrl: (c as any).whatsappApiUrl ?? undefined,
      whatsappApiKey: (c as any).whatsappApiKey ?? undefined,
      whatsappNumero: (c as any).whatsappNumero ?? undefined,
      placaApiUrl: (c as any).placaApiUrl ?? undefined,
      placaApiKey: (c as any).placaApiKey ?? undefined,
      msgOrcamento: (c as any).msgOrcamento ?? undefined,
      msgOsEntregue: (c as any).msgOsEntregue ?? undefined,
      msgLembreteRevisao: (c as any).msgLembreteRevisao ?? undefined,
      // Uma recarga (ex.: a chave de faturamento salva na hora) não descarta o que ainda não foi salvo.
    }, { keepDirtyValues: true });
  }, [q.data?.data, form]);

  const values = form.watch();
  const whatsappConfigured = Boolean(values.whatsappApiUrl && values.whatsappApiKey && values.whatsappNumero);
  const placaConfigured = Boolean(values.placaApiUrl && values.placaApiKey);

  const onSave = form.handleSubmit(async (data) => {
    await salvar.mutateAsync(data);
  });

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900}>
          Configurações
        </Typography>
        {canConfig ? (
          <Button variant="contained" onClick={onSave} disabled={salvar.isPending} data-testid="btn-salvar-config">
            Salvar
          </Button>
        ) : (
          <Typography variant="body2" color="text.secondary" data-testid="config-somente-leitura">
            Somente leitura: só o dono altera estes dados (meta e início da apuração ficam em Operacional).
          </Typography>
        )}
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar configurações.</Alert> : null}
      {salvar.isError ? <Alert severity="error">Erro ao salvar configurações.</Alert> : null}
      {testar.isError ? <Alert severity="error">Erro ao testar WhatsApp.</Alert> : null}
      {testar.data?.data.ok === false ? <Alert severity="warning">{testar.data.data.erro ?? 'Falha ao testar.'}</Alert> : null}
      {testar.data?.data.ok === true ? <Alert severity="success">WhatsApp OK.</Alert> : null}

      <Tabs value={tab} onChange={(_e, v: TabKey) => setTab(v)} variant="scrollable" scrollButtons="auto">
        <Tab value="oficina" label="Oficina" />
        <Tab value="operacional" label="Operacional" />
        <Tab value="tipos-os" label="Tipos de OS" data-testid="tab-tipos-os" />
        {canFinanceiro ? <Tab value="financeiro" label="Financeiro" data-testid="tab-financeiro" /> : null}
        <Tab value="integracoes" label="Integrações" />
        <Tab value="mensagens" label="Mensagens" />
      </Tabs>
      <Divider />

      <TabPanel value={tab} tab="oficina">
        <Box component="fieldset" disabled={!canConfig} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }} data-testid="config-oficina-campos">
        <Stack spacing={2}>
          <Controller
            control={form.control}
            name="logoUrl"
            render={({ field }) => (
              <LogoUploader
                logoUrl={field.value}
                onUploaded={(fileUrl) => {
                  field.onChange(fileUrl);
                }}
              />
            )}
          />

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller control={form.control} name="nomeOficina" render={({ field }) => <TextField label="Nome" {...field} />} />
            <Controller control={form.control} name="cnpj" render={({ field }) => <TextField label="CNPJ" {...field} />} />
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller control={form.control} name="ie" render={({ field }) => <TextField label="IE" {...field} />} />
            <Controller control={form.control} name="im" render={({ field }) => <TextField label="IM" {...field} />} />
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller control={form.control} name="telefone" render={({ field }) => <TextField label="Telefone" {...field} />} />
            <Controller control={form.control} name="email" render={({ field }) => <TextField label="Email" {...field} />} />
            <Controller control={form.control} name="site" render={({ field }) => <TextField label="Site" {...field} />} />
          </Stack>
        </Stack>
        </Box>
      </TabPanel>

      <TabPanel value={tab} tab="operacional">
        <Stack spacing={2} sx={{ maxWidth: 720 }}>
          <Box component="fieldset" disabled={!canConfig} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }} data-testid="config-operacional-campos">
          <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller
              control={form.control}
              name="valorHoraPadrao"
              render={({ field }) => <TextField label="Valor hora padrão" type="number" {...field} />}
            />
            <Controller
              control={form.control}
              name="diasGarantia"
              render={({ field }) => <TextField label="Dias de garantia" type="number" {...field} />}
            />
            <Controller
              control={form.control}
              name="osNumeroInicial"
              render={({ field }) => <TextField label="Nº inicial OS" type="number" {...field} />}
            />
          </Stack>
          <Controller
            control={form.control}
            name="textoGarantia"
            render={({ field }) => <TextField label="Texto de garantia" multiline minRows={4} {...field} />}
          />
          <FormControlLabel
            control={
              <Switch
                data-testid="config-itens-nascem-aprovados"
                checked={q.data?.data.itensNascemAprovados ?? true}
                disabled={!q.data || salvar.isPending}
                onChange={(e) => salvar.mutate({ itensNascemAprovados: e.target.checked })}
              />
            }
            label="Itens nascem aprovados (desligado: item novo na OS começa reprovado, fora do total, até ser aprovado)"
          />
          </Stack>
          </Box>
          <MetodoPrecoSection />
          {canConfig ? (
            <>
              <Divider />
              <LimitesDescontoSection />
            </>
          ) : null}
          {canIndicadores ? (
            <>
              <Divider />
              <IndicadoresConfigSection />
              <Divider />
              <AliquotasConfigSection />
            </>
          ) : null}
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="tipos-os">
        <TiposOsSection />
      </TabPanel>

      <TabPanel value={tab} tab="financeiro">
        <FinanceiroConfigPanel />
      </TabPanel>

      <TabPanel value={tab} tab="integracoes">
        <Stack spacing={3} sx={{ maxWidth: 760 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography fontWeight={900}>WhatsApp</Typography>
            <IntegracaoStatus configured={whatsappConfigured} ok={testar.data?.data.ok ?? null} />
            <Box sx={{ flex: 1 }} />
            <Button variant="outlined" onClick={() => void testar.mutate()} disabled={!whatsappConfigured || testar.isPending}>
              Testar
            </Button>
          </Stack>

          <Box component="fieldset" disabled={!canConfig} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }} data-testid="config-integracoes-campos">
          <Stack spacing={3}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller
              control={form.control}
              name="whatsappProvider"
              render={({ field }) => (
                <TextField select SelectProps={{ native: true }} label="Provider" {...field}>
                  <option value="evolution">Evolution</option>
                  <option value="twilio">Twilio</option>
                </TextField>
              )}
            />
            <Controller control={form.control} name="whatsappApiUrl" render={({ field }) => <TextField label="API URL" {...field} />} />
            <Controller
              control={form.control}
              name="whatsappNumero"
              render={({ field }) => <TextField label="Número" {...field} />}
            />
          </Stack>

          <Controller
            control={form.control}
            name="whatsappApiKey"
            render={({ field }) => (
              <TextField
                label="API Key"
                type={showWhatsKey ? 'text' : 'password'}
                {...field}
                InputProps={{
                  endAdornment: (
                    <IconButton onClick={() => setShowWhatsKey((s) => !s)} edge="end">
                      {showWhatsKey ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  ),
                }}
              />
            )}
          />

          <Stack direction="row" spacing={1} alignItems="center">
            <Typography fontWeight={900}>Placa API</Typography>
            <IntegracaoStatus configured={placaConfigured} />
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Controller control={form.control} name="placaApiUrl" render={({ field }) => <TextField label="URL" {...field} />} />
            <Controller
              control={form.control}
              name="placaApiKey"
              render={({ field }) => (
                <TextField
                  label="API Key"
                  type={showPlacaKey ? 'text' : 'password'}
                  {...field}
                  InputProps={{
                    endAdornment: (
                      <IconButton onClick={() => setShowPlacaKey((s) => !s)} edge="end">
                        {showPlacaKey ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    ),
                  }}
                />
              )}
            />
          </Stack>
          </Stack>
          </Box>
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="mensagens">
        <Box component="fieldset" disabled={!canConfig} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }} data-testid="config-mensagens-campos">
        <Stack spacing={2} sx={{ maxWidth: 860 }}>
          <TemplateEditor label="Mensagem de orçamento" value={values.msgOrcamento ?? ''} onChange={(v) => form.setValue('msgOrcamento', v, { shouldDirty: true })} />
          <TemplateEditor label="Mensagem OS entregue" value={values.msgOsEntregue ?? ''} onChange={(v) => form.setValue('msgOsEntregue', v, { shouldDirty: true })} />
          <TemplateEditor
            label="Mensagem lembrete revisão"
            value={values.msgLembreteRevisao ?? ''}
            onChange={(v) => form.setValue('msgLembreteRevisao', v, { shouldDirty: true })}
          />
        </Stack>
        </Box>
      </TabPanel>
    </Box>
  );
}

