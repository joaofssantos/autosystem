import { ClickAwayListener, Divider, Drawer, IconButton, List, Stack, Typography } from '@mui/material';
import { DoneAll } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';

import { useMarcarLida, useMarcarTodasLidas, useNotificacoes } from '../../hooks/useNotificacoes.js';
import { NotificacaoItem } from './NotificacaoItem.js';

export function NotificacaoDrawer(props: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const query = useNotificacoes();
  const marcarLida = useMarcarLida();
  const marcarTodas = useMarcarTodasLidas();

  const items = query.data?.data ?? [];

  return (
    <Drawer anchor="right" open={props.open} onClose={props.onClose}>
      <ClickAwayListener onClickAway={props.onClose}>
        <Stack sx={{ width: 380, height: '100%' }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 2 }}>
            <Typography variant="h6" fontWeight={900}>
              Notificações
            </Typography>
            <IconButton
              onClick={() => marcarTodas.mutate()}
              disabled={marcarTodas.isPending || query.data?.naoLidas === 0}
              title="Marcar todas como lidas"
            >
              <DoneAll fontSize="small" />
            </IconButton>
          </Stack>
          <Divider />
          <Stack sx={{ p: 2, flex: 1, overflowY: 'auto' }}>
            {items.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Nenhuma notificação
              </Typography>
            ) : (
              <List disablePadding sx={{ display: 'grid', gap: 1 }}>
                {items.map((n) => (
                  <NotificacaoItem
                    key={n.id}
                    item={n}
                    onClick={async () => {
                      if (!n.lida) {
                        await marcarLida.mutateAsync(n.id);
                      }
                      props.onClose();
                      if (n.link) nav(n.link);
                    }}
                  />
                ))}
              </List>
            )}
          </Stack>
        </Stack>
      </ClickAwayListener>
    </Drawer>
  );
}

