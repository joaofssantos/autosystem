import { Chip } from '@mui/material';
import type { TipoServicoInput } from '@oficina/shared';

type Cat = TipoServicoInput['categoria'];

const colorByCat: Record<Cat, 'default' | 'error' | 'warning' | 'info' | 'success'> = {
  FREIOS: 'error',
  MOTOR: 'warning',
  SUSPENSAO: 'info',
  CAMBIO: 'warning',
  ELETRICA: 'info',
  AR_CONDICIONADO: 'info',
  FUNILARIA: 'default',
  LUBRIFICACAO: 'success',
  REVISAO: 'success',
  OUTROS: 'default',
};

export function CategoriaServicoChip(props: { categoria: Cat }) {
  return <Chip size="small" label={props.categoria} color={colorByCat[props.categoria]} variant="outlined" />;
}

