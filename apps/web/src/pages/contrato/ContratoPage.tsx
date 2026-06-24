import { Alert, Box, Button, Divider, Link as MuiLink, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { AssinaturaCanvas } from '../checklist/components/AssinaturaCanvas.js';
import { useAssinarContrato, useContrato, useEnviarContrato, useGerarContrato, useSalvarContrato } from '../../hooks/useContrato.js';
import { ContratoStatusBadge } from './components/ContratoStatusBadge.js';

type TabKey = 'editor' | 'assinatura';

export function ContratoPage() {
  const params = useParams();
  const osId = params.osId as string | undefined;

  const contratoQuery = useContrato(osId);
  const gerar = useGerarContrato();
  const salvar = useSalvarContrato();
  const assinar = useAssinarContrato();
  const enviar = useEnviarContrato();

  const [tab, setTab] = useState<TabKey>('editor');
  const [texto, setTexto] = useState('');
  const [assinaturaBase64, setAssinaturaBase64] = useState<string>('');

  useEffect(() => {
    const serverTexto = contratoQuery.data?.data?.texto ?? '';
    setTexto(serverTexto);
  }, [contratoQuery.data?.data?.texto]);

  const contrato = contratoQuery.data?.data ?? null;
  const readonly = Boolean(contrato?.assinado);

  const saveIndicator = useMemo(() => {
    if (readonly) return 'Assinado';
    if (salvar.status === 'saving') return 'Salvando...';
    if (salvar.status === 'saved') return 'Salvo';
    if (salvar.status === 'error') return 'Erro ao salvar';
    return '—';
  }, [readonly, salvar.status]);

  if (!osId) return <Alert severity="error">OS inválida.</Alert>;
  if (contratoQuery.isLoading) return <Alert severity="info">Carregando contrato...</Alert>;
  if (contratoQuery.isError || !contrato) return <Alert severity="error">Erro ao carregar contrato.</Alert>;

  const header = (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }}>
        <Box sx={{ flex: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Typography variant="h5" fontWeight={900}>
              Contrato · {contrato.numero}
            </Typography>
            <ContratoStatusBadge assinado={contrato.assinado} assinadoEm={contrato.assinadoEm} />
          </Stack>
          <Typography variant="caption" color="text.secondary">
            <MuiLink component={Link} to={`/os/${osId}`} underline="hover">
              Voltar para a OS
            </MuiLink>
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          {!readonly ? (
            <Button
              variant="outlined"
              onClick={async () => {
                const res = await gerar.mutateAsync(osId);
                setTexto(res.data.texto);
              }}
              disabled={gerar.isPending}
            >
              Recarregar template
            </Button>
          ) : null}
        </Stack>
      </Stack>

      <Divider />
    </Stack>
  );

  const editor = (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="subtitle2">Editor</Typography>
          <Typography variant="caption" color="text.secondary">
            {saveIndicator}
          </Typography>
        </Stack>
        <TextField
          multiline
          minRows={18}
          value={texto}
          onChange={(e) => {
            const v = e.target.value;
            setTexto(v);
            if (!readonly) salvar.scheduleSave({ osId, texto: v });
          }}
          placeholder="Texto do contrato..."
          inputProps={{ style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' } }}
          disabled={readonly}
          fullWidth
        />
      </Stack>
    </Box>
  );

  const assinatura = (
    <Box sx={{ width: { md: 420 }, flexShrink: 0 }}>
      <Stack spacing={2}>
        <Typography variant="subtitle2">Assinatura e PDF</Typography>

        {contrato.assinado ? (
          <Stack spacing={1}>
            <Alert severity="success">Contrato finalizado.</Alert>
            {contrato.contratoUrl ? (
              <Button component={MuiLink} href={contrato.contratoUrl} target="_blank" rel="noreferrer" variant="outlined">
                Baixar PDF
              </Button>
            ) : null}
            <Button variant="contained" onClick={() => enviar.mutate(osId)} disabled={enviar.isPending}>
              Enviar por WhatsApp
            </Button>
            {enviar.isError ? <Alert severity="error">Erro ao enviar WhatsApp.</Alert> : null}
            {enviar.isSuccess ? <Alert severity="success">Enviado.</Alert> : null}
          </Stack>
        ) : (
          <Stack spacing={2}>
            <AssinaturaCanvas onChange={(b64) => setAssinaturaBase64(b64)} />
            {assinar.isError ? <Alert severity="error">Erro ao assinar contrato.</Alert> : null}
            <Button
              variant="contained"
              onClick={async () => {
                await salvar.flush({ osId, texto });
                await assinar.mutateAsync({ osId, assinaturaBase64 });
              }}
              disabled={assinar.isPending || !assinaturaBase64}
            >
              Gerar PDF e Finalizar
            </Button>
            <Typography variant="caption" color="text.secondary">
              Ao finalizar, o contrato fica somente leitura.
            </Typography>
          </Stack>
        )}
      </Stack>
    </Box>
  );

  return (
    <Box>
      {header}
      <Box sx={{ display: { xs: 'block', md: 'none' }, mb: 2 }}>
        <Tabs value={tab} onChange={(_e, v) => setTab(v)} variant="fullWidth">
          <Tab value="editor" label="Editor" />
          <Tab value="assinatura" label="Assinatura e PDF" />
        </Tabs>
      </Box>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="stretch">
        <Box sx={{ display: { xs: tab === 'editor' ? 'block' : 'none', md: 'block' }, flex: 1, minWidth: 0 }}>{editor}</Box>
        <Box sx={{ display: { xs: tab === 'assinatura' ? 'block' : 'none', md: 'block' } }}>{assinatura}</Box>
      </Stack>
    </Box>
  );
}
