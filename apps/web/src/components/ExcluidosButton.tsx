import { RestoreFromTrash } from '@mui/icons-material';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Pagination,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '../lib/api.js';
import { useCan } from '../lib/permissions.js';

type Linha = { id: string; deletedAt?: string | null; [k: string]: unknown };
type Listagem = { data: Linha[]; meta: { total: number; totalPages: number } };

export type ColunaExcluido = { titulo: string; valor: (l: Linha) => string };

const PAGE_SIZE = 10;

function mensagemDeErro(err: unknown): string {
  const m = (err as { response?: { data?: { error?: { message?: unknown } } } })?.response?.data?.error?.message;
  return typeof m === 'string' && m ? m : 'Não foi possível restaurar o registro.';
}

/**
 * W2-9: lista os cadastros excluídos (exclusão lógica) de um recurso e permite restaurar. Só o dono vê
 * (`registro:restaurar`); a API é a autoridade (403 para os demais papéis).
 */
export function ExcluidosButton(props: { recurso: string; rotulo: string; rota: string; colunas: ColunaExcluido[] }) {
  const pode = useCan('registro:restaurar');
  const [aberto, setAberto] = useState(false);
  const [page, setPage] = useState(1);
  const qc = useQueryClient();

  const lista = useQuery({
    queryKey: ['excluidos', props.recurso, page],
    queryFn: async () => (await api.get<Listagem>(`${props.rota}/excluidos`, { params: { page, pageSize: PAGE_SIZE } })).data,
    enabled: pode && aberto,
  });
  const restaurar = useMutation({
    mutationFn: async (id: string) => (await api.post(`${props.rota}/${id}/restaurar`)).data,
    onSuccess: async () => {
      await qc.invalidateQueries();
    },
  });

  if (!pode) return null;
  const linhas = lista.data?.data ?? [];

  return (
    <>
      <Button
        size="small"
        variant="outlined"
        startIcon={<RestoreFromTrash />}
        data-testid={`btn-excluidos-${props.recurso}`}
        onClick={() => {
          restaurar.reset();
          setAberto(true);
        }}
      >
        Excluídos
      </Button>
      <Dialog open={aberto} onClose={() => setAberto(false)} maxWidth="md" fullWidth>
        <DialogTitle>Excluídos — {props.rotulo}</DialogTitle>
        <DialogContent>
          {restaurar.isError ? (
            <Alert severity="error" sx={{ mb: 1 }} data-testid="restaurar-erro">
              {mensagemDeErro(restaurar.error)}
            </Alert>
          ) : null}
          {restaurar.isSuccess ? (
            <Alert severity="success" sx={{ mb: 1 }} data-testid="restaurar-ok">
              Registro restaurado.
            </Alert>
          ) : null}
          {lista.isError ? <Alert severity="error">Erro ao carregar os excluídos.</Alert> : null}
          {!lista.isLoading && linhas.length === 0 ? (
            <Typography color="text.secondary" data-testid="excluidos-vazio">
              Nenhum registro excluído.
            </Typography>
          ) : (
            <Table size="small" data-testid={`tabela-excluidos-${props.recurso}`}>
              <TableHead>
                <TableRow>
                  {props.colunas.map((c) => (
                    <TableCell key={c.titulo}>{c.titulo}</TableCell>
                  ))}
                  <TableCell>Excluído em</TableCell>
                  <TableCell align="right">Ação</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {linhas.map((l) => (
                  <TableRow key={l.id}>
                    {props.colunas.map((c) => (
                      <TableCell key={c.titulo}>{c.valor(l)}</TableCell>
                    ))}
                    <TableCell>{l.deletedAt ? new Date(l.deletedAt).toLocaleDateString('pt-BR') : ''}</TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="contained"
                        data-testid={`btn-restaurar-${l.id}`}
                        disabled={restaurar.isPending}
                        onClick={() => restaurar.mutate(l.id)}
                      >
                        Restaurar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {(lista.data?.meta.totalPages ?? 1) > 1 ? (
            <Stack alignItems="center" sx={{ mt: 1 }}>
              <Pagination count={lista.data!.meta.totalPages} page={page} onChange={(_, p) => setPage(p)} />
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAberto(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
