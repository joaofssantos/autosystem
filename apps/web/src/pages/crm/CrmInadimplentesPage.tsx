import { Alert, Box, Button, Chip, Link as MuiLink, Stack, Table, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useEnviarCobranca, useInadimplentes } from '../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { resolveRole, useCan } from '../../lib/permissions.js';
import { formatBRL, formatDataCalendario } from '../../lib/money.js';

export function CrmInadimplentesPage() {
  const q = useInadimplentes();
  const rows = q.data?.data ?? [];
  const podeCobrar = useCan('financeiro:write');
  const ehDono = resolveRole() === 'owner';
  const cobrar = useEnviarCobranca();
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string; clienteId?: string; forcavel?: boolean } | null>(null);

  const enviar = (clienteId: string, forcar = false) =>
    cobrar.mutate(
      { clienteId, forcar },
      {
        onSuccess: () => setAviso({ tipo: 'success', texto: 'Cobrança enviada.' }),
        onError: (e) => {
          const texto = apiErrorMessage(e, 'Não foi possível enviar a cobrança.');
          setAviso({ tipo: 'error', texto, clienteId, forcavel: ehDono && /já enviada/i.test(texto) });
        },
      },
    );

  return (
    <Box data-testid="inadimplentes-page">
      <Stack direction="row" alignItems="center" sx={{ mb: 2 }} spacing={1}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Inadimplentes
        </Typography>
        <Button component={Link} to="/financeiro/contas-receber?status=ATRASADO" variant="outlined">
          Ver títulos atrasados
        </Button>
      </Stack>

      {aviso ? (
        <Alert
          severity={aviso.tipo}
          sx={{ mb: 1 }}
          data-testid="cobranca-aviso"
          onClose={() => setAviso(null)}
          action={
            aviso.forcavel && aviso.clienteId ? (
              <Button color="inherit" size="small" data-testid="cobranca-forcar" onClick={() => enviar(aviso.clienteId!, true)}>
                Enviar mesmo assim
              </Button>
            ) : undefined
          }
        >
          {aviso.texto}
        </Alert>
      ) : null}
      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar inadimplentes.')}</Alert> : null}

      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" data-testid="inadimplentes-table">
          <TableHead>
            <TableRow>
              <TableCell>Cliente</TableCell>
              <TableCell>Contato</TableCell>
              <TableCell align="right">Valor em atraso</TableCell>
              <TableCell align="right">Títulos</TableCell>
              <TableCell>Vencimento mais antigo</TableCell>
              <TableCell align="right">Limite</TableCell>
              <TableCell>Bloqueio</TableCell>
              <TableCell>Última cobrança</TableCell>
              {podeCobrar ? <TableCell>Cobrança</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.clienteId} data-testid="inadimplente-row">
                <TableCell>
                  <MuiLink component={Link} to={`/clientes/${c.clienteId}`} underline="hover" fontWeight={700}>
                    {c.nome}
                  </MuiLink>
                </TableCell>
                <TableCell>{c.whatsapp ?? c.telefone ?? '—'}</TableCell>
                <TableCell align="right" sx={{ color: 'error.main', fontWeight: 700 }}>
                  {formatBRL(c.valorAtrasado)}
                </TableCell>
                <TableCell align="right">{c.titulosAtrasados}</TableCell>
                <TableCell>{formatDataCalendario(c.vencimentoMaisAntigo)}</TableCell>
                <TableCell align="right">{c.bloqueioInadimplencia ? formatBRL(c.limiteInadimplencia) : '—'}</TableCell>
                <TableCell>
                  {c.bloqueado ? (
                    <Chip size="small" color="error" label="Bloqueado" />
                  ) : c.bloqueioInadimplencia ? (
                    <Chip size="small" color="warning" label="Bloqueio ligado" />
                  ) : (
                    <Chip size="small" label="Sem bloqueio" />
                  )}
                </TableCell>
                <TableCell data-testid="inadimplente-ultima-cobranca">
                  {c.ultimaCobranca ? (
                    <>
                      {formatDataCalendario(c.ultimaCobranca.em.slice(0, 10))}{' '}
                      <Chip size="small" label={c.ultimaCobranca.status === 'ERRO' ? 'Falhou' : c.ultimaCobranca.status === 'ENVIADO' ? 'Enviada' : c.ultimaCobranca.status === 'ENTREGUE' ? 'Entregue' : 'Lida'} color={c.ultimaCobranca.status === 'ERRO' ? 'error' : 'default'} />
                    </>
                  ) : (
                    '—'
                  )}
                </TableCell>
                {podeCobrar ? (
                  <TableCell>
                    <Tooltip title={c.whatsapp ? '' : 'Cliente sem WhatsApp cadastrado'}>
                      <span>
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={!c.whatsapp || cobrar.isPending}
                          onClick={() => enviar(c.clienteId)}
                          data-testid="enviar-cobranca"
                        >
                          Enviar cobrança
                        </Button>
                      </span>
                    </Tooltip>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {rows.length === 0 && !q.isLoading ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <Alert severity="success">Nenhum cliente inadimplente.</Alert>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Box>
    </Box>
  );
}
