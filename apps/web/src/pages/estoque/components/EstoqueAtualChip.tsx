import { Chip } from '@mui/material';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function EstoqueAtualChip(props: { estoque: string | number; estoqueMinimo: string | number; unidade: string }) {
  const estoque = toNumber(props.estoque);
  const minimo = toNumber(props.estoqueMinimo);

  const level: 'success' | 'warning' | 'error' = estoque <= minimo ? 'error' : estoque <= minimo * 1.2 ? 'warning' : 'success';
  const label = `${estoque.toFixed(2).replace(/\\.00$/, '')} ${props.unidade}`;

  return <Chip size="small" label={label} color={level} variant="outlined" />;
}

