import { Card, CardContent, Chip, Stack, Typography } from '@mui/material';

import type { FipeValor } from '../../../services/pesquisa.service.js';

export function FipeResultCard(props: { value: FipeValor }) {
  const v = props.value;
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ mb: 1 }}>
          <Typography variant="h6" fontWeight={900}>
            {v.Valor}
          </Typography>
          <Chip size="small" label={`FIPE ${v.CodigoFipe}`} />
          <Typography variant="body2" color="text.secondary">
            {v.MesReferencia}
          </Typography>
        </Stack>
        <Typography variant="body2" fontWeight={700}>
          {v.Marca} · {v.Modelo} · {v.AnoModelo} · {v.Combustivel}
        </Typography>
      </CardContent>
    </Card>
  );
}

