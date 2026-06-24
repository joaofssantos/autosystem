import {
  Assignment,
  CheckCircle,
  Schedule,
  ThumbUp,
  Warning,
} from '@mui/icons-material';
import { Box, ListItemButton, ListItemIcon, ListItemText, Typography } from '@mui/material';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import type { Notificacao, NotificacaoTipo } from '../../services/notificacoes.service.js';

function iconForTipo(tipo: NotificacaoTipo) {
  switch (tipo) {
    case 'OS_PRONTA':
      return <CheckCircle fontSize="small" color="success" />;
    case 'ESTOQUE_CRITICO':
      return <Warning fontSize="small" color="warning" />;
    case 'ORCAMENTO_APROVADO':
      return <ThumbUp fontSize="small" color="primary" />;
    case 'OS_PARADA':
      return <Schedule fontSize="small" sx={{ color: 'warning.main' }} />;
    case 'OS_ALOCADA':
      return <Assignment fontSize="small" sx={{ color: 'secondary.main' }} />;
  }
}

export function NotificacaoItem(props: { item: Notificacao; onClick: () => void }) {
  const createdAt = new Date(props.item.createdAt);
  const tempo = formatDistanceToNow(createdAt, { addSuffix: true, locale: ptBR });

  return (
    <ListItemButton
      onClick={props.onClick}
      sx={{
        borderRadius: 2,
        alignItems: 'flex-start',
        bgcolor: props.item.lida ? 'transparent' : 'action.hover',
      }}
    >
      <ListItemIcon sx={{ minWidth: 36, mt: 0.25 }}>{iconForTipo(props.item.tipo)}</ListItemIcon>
      <ListItemText
        primary={
          <Typography variant="body2" fontWeight={props.item.lida ? 600 : 800}>
            {props.item.titulo}
          </Typography>
        }
        secondary={
          <Box>
            <Typography variant="body2" color="text.secondary">
              {props.item.mensagem}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {tempo}
            </Typography>
          </Box>
        }
      />
    </ListItemButton>
  );
}

