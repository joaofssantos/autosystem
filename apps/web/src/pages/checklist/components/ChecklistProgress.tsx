import { LinearProgress, Stack, Typography } from '@mui/material';

export function ChecklistProgress(props: { done: number; total: number }) {
  const pct = props.total === 0 ? 0 : Math.round((props.done / props.total) * 100);
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" justifyContent="space-between">
        <Typography variant="caption" color="text.secondary">
          Progresso
        </Typography>
        <Typography variant="caption" fontWeight={700}>
          {props.done} de {props.total}
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={pct} />
    </Stack>
  );
}

