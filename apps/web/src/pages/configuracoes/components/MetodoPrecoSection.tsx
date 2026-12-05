import { Alert, Stack, TextField } from '@mui/material';

import { MetodoPrecoSchema, type MetodoPreco } from '@oficina/shared';
import { useAtualizarConfig, useConfiguracao } from '../../../hooks/useConfiguracao.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { useCan } from '../../../lib/permissions.js';

const ROTULOS: Record<MetodoPreco, string> = {
  MARGEM: 'Margem — preço = custo ÷ (1 − lucro)',
  MARKUP: 'Markup — preço = custo × (1 + lucro)',
};

export function MetodoPrecoSection() {
  const config = useConfiguracao();
  const salvar = useAtualizarConfig();
  const podeGravar = useCan('config:write');

  return (
    <Stack spacing={1}>
      <TextField
        select
        SelectProps={{ native: true }}
        label="Método do preço de venda"
        value={config.data?.data.metodoPreco ?? 'MARGEM'}
        disabled={!podeGravar || !config.data || salvar.isPending}
        onChange={(e) => salvar.mutate({ metodoPreco: e.target.value as MetodoPreco })}
        helperText="Usado nos próximos cálculos de preço a partir do lucro padrão da peça."
      >
        {MetodoPrecoSchema.options.map((m) => (
          <option key={m} value={m}>
            {ROTULOS[m]}
          </option>
        ))}
      </TextField>
      {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error, 'Erro ao salvar o método.')}</Alert> : null}
      {salvar.isSuccess ? (
        <Alert severity="warning">
          Método alterado. Os produtos já cadastrados não são reprecificados; o novo método vale para os próximos cálculos.
        </Alert>
      ) : null}
    </Stack>
  );
}
