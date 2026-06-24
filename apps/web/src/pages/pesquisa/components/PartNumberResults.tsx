import { Alert, Box, Chip, List, ListItem, ListItemText, Stack, Typography } from '@mui/material';

import type { PartNumberResult } from '../../../services/pesquisa.service.js';

export function PartNumberResults(props: { items: PartNumberResult[]; loading?: boolean; error?: boolean }) {
  if (props.error) return <Alert severity="error">Erro ao buscar part number.</Alert>;
  if (props.loading) return <Alert severity="info">Buscando...</Alert>;
  if (props.items.length === 0) return <Alert severity="info">Nenhum resultado.</Alert>;

  return (
    <Box>
      <List disablePadding>
        {props.items.map((it) => {
          const emEstoque = it.origem === 'TENANT' && (it.estoque ? Number(it.estoque) > 0 : false);
          return (
            <ListItem key={`${it.origem}-${it.produtoId ?? it.partNumber ?? it.nome}`} sx={{ px: 0 }}>
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography fontWeight={800}>{it.nome}</Typography>
                    {it.partNumber ? <Chip size="small" label={it.partNumber} /> : null}
                    {emEstoque ? <Chip size="small" color="success" label="Em estoque" /> : null}
                  </Stack>
                }
                secondary={
                  <Typography variant="caption" color="text.secondary">
                    {it.categoria ?? '—'} {it.precoVenda ? `· R$ ${Number(it.precoVenda).toFixed(2)}` : ''}
                  </Typography>
                }
              />
            </ListItem>
          );
        })}
      </List>
    </Box>
  );
}

