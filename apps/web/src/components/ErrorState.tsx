import { Alert, Button, Stack } from '@mui/material';

export function ErrorState(props: { message: string; onRetry?: () => void }) {
  return (
    <Stack spacing={2} sx={{ p: 3 }}>
      <Alert severity="error">{props.message}</Alert>
      {props.onRetry ? (
        <Button variant="outlined" onClick={props.onRetry}>
          Tentar novamente
        </Button>
      ) : null}
    </Stack>
  );
}

