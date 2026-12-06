import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { AliquotaSchema } from '@oficina/shared';

import { useAtualizarConfig, useConfiguracao } from '../../../hooks/useConfiguracao.js';
import { apiErrorMessage } from '../../../lib/errors.js';

/** Alíquotas estimadas de imposto do DRE (W2-7). Vazio = não configurada (imposto 0 e aviso no DRE). */
export function AliquotasConfigSection() {
  const config = useConfiguracao();
  const salvar = useAtualizarConfig();
  const c = config.data?.data;
  const [servicos, setServicos] = useState('');
  const [pecas, setPecas] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!c) return;
    setServicos(c.aliquotaServicos == null ? '' : String(Number(c.aliquotaServicos)));
    setPecas(c.aliquotaPecas == null ? '' : String(Number(c.aliquotaPecas)));
  }, [c?.aliquotaServicos, c?.aliquotaPecas]); // eslint-disable-line react-hooks/exhaustive-deps

  const paraNumero = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.')));

  function gravar() {
    setErro(null);
    salvar.reset();
    const s = paraNumero(servicos);
    const p = paraNumero(pecas);
    for (const v of [s, p]) {
      const r = AliquotaSchema.safeParse(v);
      if (!r.success) return setErro(r.error.issues[0]?.message ?? 'Alíquota inválida.');
    }
    salvar.mutate({ aliquotaServicos: s, aliquotaPecas: p });
  }

  return (
    <Stack spacing={2} data-testid="config-aliquotas">
      <Typography fontWeight={900}>Impostos estimados do DRE</Typography>
      <Typography variant="body2" color="text.secondary">
        Alíquotas (em %, de 0 a menos de 100) aplicadas sobre a receita bruta de serviços e de peças para estimar os impostos no DRE. Sem alíquota, o imposto é zero.
      </Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <TextField
          size="small"
          type="number"
          label="Alíquota sobre serviços (%)"
          value={servicos}
          onChange={(e) => setServicos(e.target.value)}
          inputProps={{ min: 0, max: 99.99, step: '0.01', 'data-testid': 'config-aliquota-servicos' }}
          sx={{ width: 260 }}
        />
        <TextField
          size="small"
          type="number"
          label="Alíquota sobre peças (%)"
          value={pecas}
          onChange={(e) => setPecas(e.target.value)}
          inputProps={{ min: 0, max: 99.99, step: '0.01', 'data-testid': 'config-aliquota-pecas' }}
          sx={{ width: 260 }}
        />
        <Button variant="outlined" onClick={gravar} disabled={!c || salvar.isPending} data-testid="config-aliquotas-salvar">
          Salvar
        </Button>
      </Stack>
      {erro ? <Alert severity="error" data-testid="config-aliquotas-erro">{erro}</Alert> : null}
      {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error, 'Erro ao salvar.')}</Alert> : null}
      {salvar.isSuccess ? <Alert severity="success" data-testid="config-aliquotas-ok">Alíquotas salvas.</Alert> : null}
    </Stack>
  );
}
