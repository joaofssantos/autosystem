import { Box, Button, Stack, Typography } from '@mui/material';

export function EmptyState(props: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Box sx={{ p: 4, textAlign: 'center' }}>
      <Stack spacing={1.5} alignItems="center">
        {props.icon ? <Box sx={{ fontSize: 44, lineHeight: 1 }}>{props.icon}</Box> : null}
        <Typography variant="h6" fontWeight={900}>
          {props.title}
        </Typography>
        {props.description ? (
          <Typography variant="body2" color="text.secondary">
            {props.description}
          </Typography>
        ) : null}
        {props.actionLabel && props.onAction ? (
          <Button variant="contained" onClick={props.onAction}>
            {props.actionLabel}
          </Button>
        ) : null}
      </Stack>
    </Box>
  );
}

