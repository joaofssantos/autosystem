import { Chip } from '@mui/material';

import { formatDiaMes } from '../../../lib/money.js';

export function OsFaturadaChip(props: { faturadaEm?: string | null }) {
  if (!props.faturadaEm) return null;
  return <Chip size="small" color="success" label={`Faturada em ${formatDiaMes(props.faturadaEm)}`} data-testid="os-faturada-em" />;
}
