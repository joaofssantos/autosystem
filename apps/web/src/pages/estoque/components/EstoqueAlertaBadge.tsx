import { ErrorOutline } from '@mui/icons-material';
import { Tooltip } from '@mui/material';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function EstoqueAlertaBadge(props: { estoque: string | number; estoqueMinimo: string | number }) {
  const estoque = toNumber(props.estoque);
  const minimo = toNumber(props.estoqueMinimo);
  const emAlerta = estoque <= minimo;

  if (!emAlerta) return null;

  return (
    <Tooltip title="Abaixo do mínimo">
      <ErrorOutline fontSize="small" color="error" />
    </Tooltip>
  );
}

