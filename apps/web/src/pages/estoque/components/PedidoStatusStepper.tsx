import { Box, Step, StepLabel, Stepper } from '@mui/material';

export type PedidoStatus = 'RASCUNHO' | 'ENVIADO' | 'RECEBIDO' | 'CANCELADO';

const steps: PedidoStatus[] = ['RASCUNHO', 'ENVIADO', 'RECEBIDO'];

function getActiveStep(status: PedidoStatus) {
  if (status === 'RASCUNHO') return 0;
  if (status === 'ENVIADO') return 1;
  if (status === 'RECEBIDO') return 2;
  return 0;
}

export function PedidoStatusStepper(props: { status: PedidoStatus }) {
  if (props.status === 'CANCELADO') {
    return <Box sx={{ fontSize: 12, color: 'text.secondary' }}>Cancelado</Box>;
  }

  return (
    <Stepper activeStep={getActiveStep(props.status)} alternativeLabel sx={{ width: '100%' }}>
      {steps.map((label) => (
        <Step key={label}>
          <StepLabel>{label}</StepLabel>
        </Step>
      ))}
    </Stepper>
  );
}

