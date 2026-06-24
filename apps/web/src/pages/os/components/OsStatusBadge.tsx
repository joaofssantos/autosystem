import { Chip } from '@mui/material';
import type { StatusOs } from '../../../services/os.service.js';

const colorByStatus: Record<StatusOs, 'default' | 'info' | 'success' | 'warning' | 'error'> = {
  ABERTA: 'info',
  AGUARDANDO_APROVACAO: 'warning',
  APROVADA: 'success',
  EM_EXECUCAO: 'info',
  AGUARDANDO_PECA: 'warning',
  PRONTA: 'success',
  ENTREGUE: 'default',
  CANCELADA: 'error',
};

export function OsStatusBadge(props: { status: StatusOs }) {
  return <Chip data-testid="os-status-badge" size="small" label={props.status} color={colorByStatus[props.status]} variant="outlined" />;
}
