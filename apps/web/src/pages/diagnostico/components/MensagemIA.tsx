import { Box, Stack, Typography } from '@mui/material';
import ReactMarkdown from 'react-markdown';

export function MensagemIA(props: { text: string; timestamp?: string; streaming?: boolean }) {
  return (
    <Stack alignItems="flex-start" spacing={0.5} sx={{ my: 1 }}>
      <Box
        sx={{
          bgcolor: 'grey.100',
          border: (t) => `1px solid ${t.palette.divider}`,
          px: 1.5,
          py: 1,
          borderRadius: 2,
          maxWidth: '85%',
          overflow: 'hidden',
          '& pre': {
            bgcolor: 'grey.900',
            color: 'grey.50',
            p: 1,
            borderRadius: 1.5,
            overflowX: 'auto',
            fontSize: 12,
          },
          '& code': {
            bgcolor: 'grey.200',
            px: 0.5,
            borderRadius: 1,
            fontSize: 12,
          },
        }}
      >
        <ReactMarkdown>{props.text}</ReactMarkdown>
        {props.streaming ? (
          <Box
            component="span"
            sx={{
              display: 'inline-block',
              width: 8,
              height: 16,
              ml: 0.5,
              bgcolor: 'text.primary',
              borderRadius: 0.5,
              '@keyframes blink': { '0%': { opacity: 1 }, '50%': { opacity: 0 }, '100%': { opacity: 1 } },
              animation: 'blink 1s infinite',
              verticalAlign: 'baseline',
            }}
          />
        ) : null}
      </Box>
      {props.timestamp ? (
        <Typography variant="caption" color="text.secondary">
          {new Date(props.timestamp).toLocaleString()}
        </Typography>
      ) : null}
    </Stack>
  );
}

