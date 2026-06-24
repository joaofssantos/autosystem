import { Chip } from '@mui/material';

export function IntegracaoStatus(props: { configured: boolean; ok?: boolean | null }) {
  if (!props.configured) return <Chip size="small" label="Não configurado" />;
  if (props.ok === true) return <Chip size="small" color="success" label="Conectado" />;
  if (props.ok === false) return <Chip size="small" color="error" label="Erro" />;
  return <Chip size="small" color="warning" label="Não testado" />;
}

