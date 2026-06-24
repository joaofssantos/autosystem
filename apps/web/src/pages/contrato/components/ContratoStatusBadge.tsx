import { Chip } from '@mui/material';

export function ContratoStatusBadge(props: { assinado: boolean; assinadoEm?: string | null }) {
  if (props.assinado) {
    return <Chip size="small" color="success" label={props.assinadoEm ? `Assinado em ${new Date(props.assinadoEm).toLocaleString('pt-BR')}` : 'Assinado'} />;
  }
  return <Chip size="small" variant="outlined" label="Rascunho" />;
}

