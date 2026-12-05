import { Box, Stack, TextField } from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';

export function OtpInput(props: { onComplete: (otp: string) => void; disabled?: boolean }) {
  const [values, setValues] = useState<string[]>(Array.from({ length: 6 }).map(() => ''));
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  const otp = useMemo(() => values.join(''), [values]);
  // O callback fica em ref: o pai recria a função a cada render e isso não pode reenviar o código.
  const onComplete = useRef(props.onComplete);
  onComplete.current = props.onComplete;

  useEffect(() => {
    if (/^\d{6}$/.test(otp)) onComplete.current(otp);
  }, [otp]);

  const onChangeAt = (idx: number, v: string) => {
    const digit = v.replace(/\D/g, '').slice(-1);
    setValues((prev) => {
      const next = [...prev];
      next[idx] = digit;
      return next;
    });
    if (digit && idx < 5) refs.current[idx + 1]?.focus();
  };

  const onKeyDownAt = (idx: number, key: string) => {
    if (key === 'Backspace' && !values[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
      setValues((prev) => {
        const next = [...prev];
        next[idx - 1] = '';
        return next;
      });
    }
  };

  return (
    <Box>
      <Stack direction="row" spacing={1}>
        {values.map((v, idx) => (
          <TextField
            key={idx}
            autoFocus={idx === 0}
            inputRef={(el) => {
              refs.current[idx] = el;
            }}
            value={v}
            onChange={(e) => onChangeAt(idx, e.target.value)}
            onKeyDown={(e) => onKeyDownAt(idx, e.key)}
            inputProps={{
              inputMode: 'numeric',
              maxLength: 1,
              style: { textAlign: 'center', fontWeight: 900, fontSize: 18 },
            }}
            size="small"
            disabled={props.disabled}
            sx={{ width: 56 }}
          />
        ))}
      </Stack>
    </Box>
  );
}

