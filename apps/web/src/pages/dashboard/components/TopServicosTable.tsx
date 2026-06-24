import { Box, Card, CardContent, LinearProgress, Stack, Typography } from '@mui/material';

export function TopServicosTable(props: { data: Array<{ nome: string; categoria: string; quantidade: number; receita: number }> }) {
  const max = Math.max(1, ...props.data.map((d) => d.receita));

  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
          Top serviços
        </Typography>
        <Stack spacing={1.2}>
          {props.data.map((s, idx) => (
            <Box key={`${s.nome}-${idx}`}>
              <Stack direction="row" justifyContent="space-between">
                <Typography fontWeight={800}>
                  {idx + 1}. {s.nome}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    ({s.categoria})
                  </Typography>
                </Typography>
                <Typography variant="body2" fontWeight={800}>
                  R$ {s.receita.toFixed(2)}
                </Typography>
              </Stack>
              <LinearProgress variant="determinate" value={(s.receita / max) * 100} />
            </Box>
          ))}
          {!props.data.length ? <Typography color="text.secondary">Sem dados no período.</Typography> : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

