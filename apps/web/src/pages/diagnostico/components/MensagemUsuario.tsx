import { Box, Stack, Typography } from '@mui/material';

export function MensagemUsuario(props: { text: string; timestamp?: string }) {
  return (
    <Stack alignItems="flex-end" spacing={0.5} sx={{ my: 1 }}>
      <Box
        sx={{
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          px: 1.5,
          py: 1,
          borderRadius: 2,
          maxWidth: '85%',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        <Typography variant="body2">{props.text}</Typography>
      </Box>
      {props.timestamp ? (
        <Typography variant="caption" color="text.secondary">
          {new Date(props.timestamp).toLocaleString()}
        </Typography>
      ) : null}
    </Stack>
  );
}

