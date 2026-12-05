import { Chip } from '@mui/material';
import type { StatusTitulo } from '@oficina/shared';

const MAP: Record<StatusTitulo, { label: string; color: 'default' | 'success' | 'error' | 'warning' | 'info' }> = {
  A_VENCER: { label: 'A vencer', color: 'info' },
  ATRASADO: { label: 'Atrasado', color: 'error' },
  PAGO: { label: 'Pago', color: 'success' },
  CANCELADO: { label: 'Cancelado', color: 'default' },
};

export function StatusTituloChip(props: { status: StatusTitulo }) {
  const m = MAP[props.status];
  return <Chip size="small" label={m.label} color={m.color} data-testid="titulo-status" />;
}
