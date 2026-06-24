import { Button, ButtonGroup } from '@mui/material';

export type SemaforoValue = 'OK' | 'ATENCAO' | 'CRITICO' | null;

export function SemaforoInput(props: { value: SemaforoValue; onChange: (v: SemaforoValue) => void }) {
  return (
    <ButtonGroup size="small">
      <Button
        variant={props.value === 'OK' ? 'contained' : 'outlined'}
        color="success"
        onClick={() => props.onChange(props.value === 'OK' ? null : 'OK')}
      >
        OK
      </Button>
      <Button
        variant={props.value === 'ATENCAO' ? 'contained' : 'outlined'}
        color="warning"
        onClick={() => props.onChange(props.value === 'ATENCAO' ? null : 'ATENCAO')}
      >
        ATENÇÃO
      </Button>
      <Button
        variant={props.value === 'CRITICO' ? 'contained' : 'outlined'}
        color="error"
        onClick={() => props.onChange(props.value === 'CRITICO' ? null : 'CRITICO')}
      >
        CRÍTICO
      </Button>
    </ButtonGroup>
  );
}

