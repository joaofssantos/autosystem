import { Delete, Edit } from '@mui/icons-material';
import { Alert, Button, Chip, IconButton, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import { useState } from 'react';

import { TIPO_OS_NOME_MAX } from '@oficina/shared';

import { useAtualizarTipoOs, useCriarTipoOs, useExcluirTipoOs, useTiposOs } from '../../../hooks/useTiposOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { useCan } from '../../../lib/permissions.js';

/** W3-B: Configurações → Tipos de OS. Ler: config:read; criar/editar/inativar/excluir: config:write. */
export function TiposOsSection() {
  const podeEscrever = useCan('config:write');
  const lista = useTiposOs();
  const criar = useCriarTipoOs();
  const atualizar = useAtualizarTipoOs();
  const excluir = useExcluirTipoOs();
  const [nome, setNome] = useState('');
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);

  const erro = criar.error ?? atualizar.error ?? excluir.error;
  const tipos = lista.data?.data ?? [];

  return (
    <Stack spacing={2} sx={{ maxWidth: 720 }} data-testid="tipos-os-section">
      <Typography variant="body2" color="text.secondary">
        Classifique as OS (revisão, funilaria, garantia…). Inativar tira o tipo das listas de escolha, mas ele continua nas OS antigas e nos relatórios.
      </Typography>
      {!podeEscrever ? <Alert severity="info">Somente leitura: só o dono cadastra e altera tipos de OS.</Alert> : null}
      {erro ? <Alert severity="error" data-testid="tipos-os-erro">{apiErrorMessage(erro, 'Não foi possível concluir a operação.')}</Alert> : null}
      {lista.isError ? <Alert severity="error">Erro ao carregar os tipos de OS.</Alert> : null}

      {podeEscrever ? (
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Novo tipo de OS"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            inputProps={{ maxLength: TIPO_OS_NOME_MAX, 'data-testid': 'tipo-os-nome' }}
          />
          <Button
            variant="contained"
            disabled={nome.trim() === '' || criar.isPending}
            data-testid="tipo-os-adicionar"
            onClick={() => {
              criar.reset();
              criar.mutate({ nome }, { onSuccess: () => setNome('') });
            }}
          >
            Adicionar
          </Button>
        </Stack>
      ) : null}

      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Nome</TableCell>
            <TableCell>Situação</TableCell>
            <TableCell align="right">OS</TableCell>
            {podeEscrever ? <TableCell align="right">Ações</TableCell> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {tipos.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4}>
                <Typography variant="body2" color="text.secondary">
                  Nenhum tipo cadastrado.
                </Typography>
              </TableCell>
            </TableRow>
          ) : null}
          {tipos.map((t) => (
            <TableRow key={t.id} data-testid={`tipo-os-${t.nome}`}>
              <TableCell>
                {editando?.id === t.id ? (
                  <TextField
                    size="small"
                    value={editando.nome}
                    onChange={(e) => setEditando({ id: t.id, nome: e.target.value })}
                    inputProps={{ maxLength: TIPO_OS_NOME_MAX, 'data-testid': 'tipo-os-editar-nome' }}
                  />
                ) : (
                  t.nome
                )}
              </TableCell>
              <TableCell>
                <Chip size="small" color={t.ativo ? 'success' : 'default'} label={t.ativo ? 'Ativo' : 'Inativo'} />
              </TableCell>
              <TableCell align="right">{t.totalOs ?? 0}</TableCell>
              {podeEscrever ? (
                <TableCell align="right">
                  {editando?.id === t.id ? (
                    <>
                      <Button
                        size="small"
                        data-testid="tipo-os-salvar"
                        onClick={() => {
                          atualizar.reset();
                          atualizar.mutate({ id: t.id, data: { nome: editando.nome } }, { onSuccess: () => setEditando(null) });
                        }}
                      >
                        Salvar
                      </Button>
                      <Button size="small" onClick={() => setEditando(null)}>
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    <>
                      <Tooltip title="Renomear">
                        <IconButton size="small" aria-label={`Renomear ${t.nome}`} onClick={() => setEditando({ id: t.id, nome: t.nome })}>
                          <Edit fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Button
                        size="small"
                        data-testid={`tipo-os-alternar-${t.nome}`}
                        onClick={() => {
                          atualizar.reset();
                          atualizar.mutate({ id: t.id, data: { ativo: !t.ativo } });
                        }}
                      >
                        {t.ativo ? 'Inativar' : 'Reativar'}
                      </Button>
                      <Tooltip title="Excluir (só sem OS usando)">
                        <IconButton
                          size="small"
                          aria-label={`Excluir ${t.nome}`}
                          data-testid={`tipo-os-excluir-${t.nome}`}
                          onClick={() => {
                            excluir.reset();
                            excluir.mutate(t.id);
                          }}
                        >
                          <Delete fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </>
                  )}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
  );
}
