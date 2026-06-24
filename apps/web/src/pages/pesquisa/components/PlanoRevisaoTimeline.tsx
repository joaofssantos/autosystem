import { Alert, Box, Card, CardContent, Divider, Stack, Typography } from '@mui/material';

export type PlanoRevisaoItem = { km: number; descricao: string; itens: string[] };

export function PlanoRevisaoTimeline(props: { items: PlanoRevisaoItem[] }) {
  const sorted = [...props.items].sort((a, b) => a.km - b.km);

  if (sorted.length === 0) {
    return <Alert severity="info">Nenhum plano de revisão disponível.</Alert>;
  }

  return (
    <Stack spacing={2}>
      {sorted.map((it, idx) => (
        <Card key={`${it.km}-${idx}`} sx={{ borderRadius: 3 }}>
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="h6" fontWeight={900}>
                {it.km.toLocaleString()} km
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {it.descricao}
              </Typography>
            </Stack>
            <Divider sx={{ my: 1.5 }} />
            <Box component="ul" sx={{ my: 0, pl: 3 }}>
              {it.itens.map((item) => (
                <li key={item}>
                  <Typography variant="body2">{item}</Typography>
                </li>
              ))}
            </Box>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}

