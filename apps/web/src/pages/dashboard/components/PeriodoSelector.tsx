import { Button, ButtonGroup, Stack, TextField } from '@mui/material';
import { useState } from 'react';

import type { PeriodoGerencial } from '../../../services/dashboard.service.js';

export type PeriodoState = { periodo: PeriodoGerencial; de?: string; ate?: string };

export function PeriodoSelector(props: { value: PeriodoState; onChange: (v: PeriodoState) => void }) {
  const [de, setDe] = useState(props.value.de ?? '');
  const [ate, setAte] = useState(props.value.ate ?? '');

  const setPeriodo = (p: PeriodoGerencial) => {
    if (p !== 'personalizado') props.onChange({ periodo: p });
    else props.onChange({ periodo: 'personalizado', de, ate });
  };

  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
      <ButtonGroup size="small" variant="outlined">
        <Button onClick={() => setPeriodo('hoje')} variant={props.value.periodo === 'hoje' ? 'contained' : 'outlined'}>
          Hoje
        </Button>
        <Button onClick={() => setPeriodo('semana')} variant={props.value.periodo === 'semana' ? 'contained' : 'outlined'}>
          Semana
        </Button>
        <Button onClick={() => setPeriodo('mes')} variant={props.value.periodo === 'mes' ? 'contained' : 'outlined'}>
          Mês
        </Button>
        <Button
          onClick={() => setPeriodo('personalizado')}
          variant={props.value.periodo === 'personalizado' ? 'contained' : 'outlined'}
        >
          Personalizado
        </Button>
      </ButtonGroup>

      {props.value.periodo === 'personalizado' ? (
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="De (ISO)"
            value={de}
            onChange={(e) => {
              setDe(e.target.value);
              props.onChange({ periodo: 'personalizado', de: e.target.value, ate });
            }}
            placeholder="2026-05-01T00:00:00.000Z"
          />
          <TextField
            size="small"
            label="Até (ISO)"
            value={ate}
            onChange={(e) => {
              setAte(e.target.value);
              props.onChange({ periodo: 'personalizado', de, ate: e.target.value });
            }}
            placeholder="2026-05-31T23:59:59.999Z"
          />
        </Stack>
      ) : null}
    </Stack>
  );
}

