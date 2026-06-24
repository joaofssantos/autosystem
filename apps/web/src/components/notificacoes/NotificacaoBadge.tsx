import { Notifications } from '@mui/icons-material';
import { Badge, IconButton } from '@mui/material';
import { useState } from 'react';

import { useNotificacoes } from '../../hooks/useNotificacoes.js';
import { NotificacaoDrawer } from './NotificacaoDrawer.js';

export function NotificacaoBadge() {
  const query = useNotificacoes();
  const [open, setOpen] = useState(false);

  const naoLidas = query.data?.naoLidas ?? 0;

  return (
    <>
      <IconButton onClick={() => setOpen(true)} aria-label="Notificações">
        {naoLidas > 0 ? (
          <Badge color="error" badgeContent={naoLidas} max={99}>
            <Notifications fontSize="small" />
          </Badge>
        ) : (
          <Notifications fontSize="small" />
        )}
      </IconButton>
      <NotificacaoDrawer open={open} onClose={() => setOpen(false)} />
    </>
  );
}

