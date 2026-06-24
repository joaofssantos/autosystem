import { Card, CardActionArea, CardContent, Chip, Stack, Typography } from '@mui/material';

import type { PortalOsRow } from '../../../services/portal.service.js';

function statusColor(status: string): 'default' | 'success' | 'warning' | 'info' | 'error' {
  if (status === 'ENTREGUE') return 'success';
  if (status === 'CANCELADA') return 'error';
  if (status === 'AGUARDANDO_APROVACAO') return 'warning';
  if (status === 'EM_EXECUCAO') return 'info';
  return 'default';
}

export function PortalOsCard(props: { os: PortalOsRow; onClick: () => void }) {
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardActionArea onClick={props.onClick}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography fontWeight={900}>{props.os.numero}</Typography>
            <Chip size="small" label={props.os.status} color={statusColor(props.os.status)} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {props.os.veiculo ? `${props.os.veiculo.marca} ${props.os.veiculo.modelo} · ${props.os.veiculo.placa}` : '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {new Date(props.os.createdAt).toLocaleDateString()}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

