import { Add } from '@mui/icons-material';
import { Box, Chip, IconButton, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';

function normalizeDtc(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function DtcInput(props: { value: string[]; onChange: (dtcs: string[]) => void; disabled?: boolean }) {
  const [input, setInput] = useState('');

  const add = () => {
    const next = normalizeDtc(input);
    if (!next) return;
    if (props.value.includes(next)) {
      setInput('');
      return;
    }
    props.onChange([...props.value, next].slice(0, 20));
    setInput('');
  };

  return (
    <Box>
      <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
        DTCs
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <TextField
          size="small"
          label="Adicionar DTC"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => (e.key === 'Enter' ? (e.preventDefault(), add()) : undefined)}
          disabled={props.disabled}
          sx={{ flex: 1 }}
        />
        <IconButton color="primary" onClick={add} disabled={props.disabled}>
          <Add />
        </IconButton>
      </Stack>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {props.value.map((d) => (
          <Chip key={d} label={d} onDelete={props.disabled ? undefined : () => props.onChange(props.value.filter((x) => x !== d))} />
        ))}
      </Stack>
    </Box>
  );
}

