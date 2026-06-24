import { Box, Chip, Stack, Typography } from '@mui/material';

function statusColor(status: string): 'default' | 'success' | 'warning' | 'error' | 'info' {
  if (status === 'ENTREGUE') return 'success';
  if (status === 'CANCELADA') return 'error';
  if (status === 'AGUARDANDO_PECA' || status === 'AGUARDANDO_APROVACAO') return 'warning';
  return 'info';
}

export function HistoricoVeiculoTimeline(props: { os: any[] }) {
  const ordered = [...props.os].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return (
    <Stack spacing={1}>
      {ordered.map((o) => (
        <Box key={o.id} sx={{ pl: 2, position: 'relative' }}>
          <Box sx={{ position: 'absolute', left: 4, top: 6, bottom: 6, width: 2, bgcolor: 'divider' }} />
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip size="small" label={o.status} color={statusColor(String(o.status))} variant="outlined" />
            <Typography fontWeight={900}>{o.numero}</Typography>
            <Typography variant="caption" color="text.secondary">
              {new Date(o.createdAt).toLocaleDateString()}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Total: R$ {Number(o.total ?? 0).toFixed(2)}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}

