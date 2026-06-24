import { Alert, Box, Chip, Stack, Typography } from '@mui/material';

import type { InteracaoCrmRow } from '../../../services/crm.service.js';

export function InteracaoTimeline(props: { items: InteracaoCrmRow[]; loading?: boolean; error?: boolean }) {
  if (props.error) return <Alert severity="error">Erro ao carregar interações.</Alert>;
  if (props.loading) return <Alert severity="info">Carregando...</Alert>;
  if (props.items.length === 0) return <Alert severity="info">Nenhuma interação.</Alert>;

  return (
    <Stack spacing={1.5}>
      {props.items.map((it) => (
        <Box key={it.id} sx={{ p: 1.5, borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}` }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography fontWeight={900}>{it.canal}</Typography>
            <Chip size="small" label={it.tipo} />
            <Chip size="small" label={it.status} color={it.status === 'ERRO' ? 'error' : 'default'} />
            <Typography variant="caption" color="text.secondary">
              {new Date(it.createdAt).toLocaleString()}
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
            {it.mensagem}
          </Typography>
          {it.erro ? (
            <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1 }}>
              {it.erro}
            </Typography>
          ) : null}
        </Box>
      ))}
    </Stack>
  );
}

