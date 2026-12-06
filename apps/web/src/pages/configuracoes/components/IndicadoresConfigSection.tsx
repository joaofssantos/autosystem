import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { DiaSchema, MetaLucroEquipeSchema } from '@oficina/shared';

import { useAtualizarConfig, useConfiguracao } from '../../../hooks/useConfiguracao.js';
import { apiErrorMessage } from '../../../lib/errors.js';

/** Início da apuração e meta de lucro da equipe (W2-5). Vazio = não configurado. */
export function IndicadoresConfigSection() {
  const config = useConfiguracao();
  const salvar = useAtualizarConfig();
  const c = config.data?.data;
  const [inicio, setInicio] = useState('');
  const [meta, setMeta] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!c) return;
    setInicio(c.inicioApuracao ? String(c.inicioApuracao).slice(0, 10) : '');
    setMeta(c.metaLucroEquipe == null ? '' : String(Number(c.metaLucroEquipe)));
  }, [c?.inicioApuracao, c?.metaLucroEquipe]); // eslint-disable-line react-hooks/exhaustive-deps

  function gravar() {
    setErro(null);
    salvar.reset();
    const inicioVal = inicio.trim() === '' ? null : inicio;
    const metaVal = meta.trim() === '' ? null : Number(meta.replace(',', '.'));
    if (inicioVal !== null && !DiaSchema.safeParse(inicioVal).success) return setErro('Data de início da apuração inválida.');
    const m = MetaLucroEquipeSchema.safeParse(metaVal);
    if (!m.success) return setErro(m.error.issues[0]?.message ?? 'Meta inválida.');
    salvar.mutate({ inicioApuracao: inicioVal, metaLucroEquipe: metaVal });
  }

  return (
    <Stack spacing={2} data-testid="config-indicadores">
      <Typography fontWeight={900}>Indicadores econômicos</Typography>
      <Typography variant="body2" color="text.secondary">
        O início da apuração limita o período dos indicadores. A meta de lucro (em %, de 0 a menos de 100) calcula o objetivo de faturamento.
      </Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <TextField
          size="small"
          type="date"
          label="Início da apuração"
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          InputLabelProps={{ shrink: true }}
          inputProps={{ 'data-testid': 'config-inicio-apuracao' }}
          sx={{ width: 220 }}
        />
        <TextField
          size="small"
          type="number"
          label="Meta de lucro da equipe (%)"
          value={meta}
          onChange={(e) => setMeta(e.target.value)}
          inputProps={{ min: 0, max: 99.99, step: '0.01', 'data-testid': 'config-meta-lucro' }}
          sx={{ width: 240 }}
        />
        <Button variant="outlined" onClick={gravar} disabled={!c || salvar.isPending} data-testid="config-indicadores-salvar">
          Salvar
        </Button>
      </Stack>
      {erro ? <Alert severity="error" data-testid="config-indicadores-erro">{erro}</Alert> : null}
      {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error, 'Erro ao salvar.')}</Alert> : null}
      {salvar.isSuccess ? <Alert severity="success" data-testid="config-indicadores-ok">Indicadores salvos.</Alert> : null}
    </Stack>
  );
}
