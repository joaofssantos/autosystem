import { Alert, Box, Button, Chip, Link as MuiLink, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

import { useInadimplentes } from '../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL, formatDataCalendario } from '../../lib/money.js';

export function CrmInadimplentesPage() {
  const q = useInadimplentes();
  const rows = q.data?.data ?? [];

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
              </TableRow>
            ))}
            {rows.length === 0 && !q.isLoading ? (
              <TableRow>
                <TableCell colSpan={7}>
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
