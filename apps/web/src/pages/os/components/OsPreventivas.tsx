import { Alert, Box, Chip, Stack, Typography } from '@mui/material';

import { usePreventivasDaOs } from '../../../hooks/usePreventivas.js';
import { formatDataCalendario } from '../../../lib/money.js';

/** Preventivas geradas por esta OS (somente leitura — W1-10). Some quando não há nenhuma. */
export function OsPreventivas({ osId }: { osId: string }) {
  const q = usePreventivasDaOs(osId);
  const rows = q.data ?? [];
  if (rows.length === 0) return null;
  return (
    <Box sx={{ mt: 2 }} data-testid="os-preventivas">
      <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
        Preventivas geradas
      </Typography>
      <Stack spacing={1}>
        {rows.map((p) => (
          <Alert key={p.id} severity="info" icon={false} data-testid="os-preventiva-item">
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <strong>{p.descricao}</strong>
              <span>
                {p.dataPrevista ? `até ${formatDataCalendario(p.dataPrevista)}` : ''}
                {p.dataPrevista && p.kmPrevisto != null ? ' ou ' : ''}
                {p.kmPrevisto != null ? `${p.kmPrevisto.toLocaleString('pt-BR')} km` : ''}
              </span>
              <Chip size="small" label={p.situacao} />
            </Stack>
          </Alert>
        ))}
      </Stack>
    </Box>
  );
}
