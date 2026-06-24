import { Box, Stack, TextField, Typography } from '@mui/material';
import { useMemo } from 'react';

function highlightVars(text: string): Array<{ type: 'text' | 'var'; value: string }> {
  const parts: Array<{ type: 'text' | 'var'; value: string }> = [];
  const re = /\{[a-zA-Z0-9_]+\}/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ type: 'text', value: text.slice(last, idx) });
    parts.push({ type: 'var', value: m[0] });
    last = idx + m[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });
  return parts;
}

export function TemplateEditor(props: { label: string; value: string; onChange: (v: string) => void }) {
  const preview = useMemo(() => highlightVars(props.value), [props.value]);
  return (
    <Stack spacing={1}>
      <TextField label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)} multiline minRows={3} />
      <Box>
        <Typography variant="caption" color="text.secondary">
          Preview:
        </Typography>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
          {preview.map((p, i) =>
            p.type === 'var' ? (
              <Box key={i} component="span" sx={{ color: 'primary.main', fontWeight: 800 }}>
                {p.value}
              </Box>
            ) : (
              <Box key={i} component="span">
                {p.value}
              </Box>
            ),
          )}
        </Typography>
      </Box>
    </Stack>
  );
}

