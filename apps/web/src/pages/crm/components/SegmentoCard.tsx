import { Card, CardActionArea, CardContent, Stack, Typography } from '@mui/material';

import type { SegmentoCliente } from '../../../services/crm.service.js';

const colors: Record<SegmentoCliente, { bg: string; fg: string }> = {
  ativo: { bg: 'success.light', fg: 'success.contrastText' },
  em_risco: { bg: 'warning.light', fg: 'warning.contrastText' },
  inativo: { bg: 'grey.300', fg: 'text.primary' },
  vip: { bg: 'secondary.light', fg: 'secondary.contrastText' },
};

export function SegmentoCard(props: {
  segmento: SegmentoCliente;
  label: string;
  count: number;
  onClick: () => void;
}) {
  const c = colors[props.segmento];
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardActionArea onClick={props.onClick}>
        <CardContent>
          <Stack spacing={0.5}>
            <Typography variant="overline" color="text.secondary">
              {props.label}
            </Typography>
            <Typography variant="h4" fontWeight={900}>
              {props.count}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              clientes
            </Typography>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

