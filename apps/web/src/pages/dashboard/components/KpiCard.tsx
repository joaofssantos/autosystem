import { Card, CardContent, Stack, Typography } from '@mui/material';

export function KpiCard(props: {
  label: string;
  value: string;
  icon: JSX.Element;
  variacaoPercent?: number;
}) {
  const v = props.variacaoPercent;
  const up = typeof v === 'number' && v >= 0;
  const color = typeof v === 'number' ? (up ? 'success.main' : 'error.main') : 'text.secondary';
  const sign = typeof v === 'number' ? (up ? '↑' : '↓') : '';
  const text = typeof v === 'number' ? `${sign} ${Math.abs(v).toFixed(1)}%` : null;

  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack direction="row" spacing={1.5} alignItems="center">
          {props.icon}
          <Stack sx={{ flex: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {props.label}
            </Typography>
            <Typography variant="h6" fontWeight={900}>
              {props.value}
            </Typography>
          </Stack>
          {text ? (
            <Typography variant="body2" fontWeight={800} sx={{ color }}>
              {text}
            </Typography>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

