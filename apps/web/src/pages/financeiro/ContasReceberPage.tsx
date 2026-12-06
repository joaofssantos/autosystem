import { Alert, Box, Button, Card, CardContent, Link as MuiLink, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { STATUS_TITULO, type StatusTitulo, type TituloReceberDTO } from '@oficina/shared';

import { ClienteSearch, type ClienteOption } from '../../components/ClienteSearch.js';
import { useTitulos } from '../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL, formatDataCalendario } from '../../lib/money.js';
import { useCan } from '../../lib/permissions.js';
import { BaixarTituloDialog } from './components/BaixarTituloDialog.js';
import { StatusTituloChip } from './components/StatusTituloChip.js';

const STATUS_LABEL: Record<StatusTitulo, string> = {
  A_VENCER: 'A vencer',
  ATRASADO: 'Atrasado',
  PAGO: 'Pago',
  CANCELADO: 'Cancelado',
};

function Total(props: { label: string; value: string; testid: string; color?: string }) {
  return (
    <Card sx={{ borderRadius: 3, flex: 1 }}>
      <CardContent>
        <Typography variant="caption" color="text.secondary">
          {props.label}
        </Typography>
        <Typography variant="h6" fontWeight={900} color={props.color} data-testid={props.testid}>
          {props.value}
        </Typography>
      </CardContent>
    </Card>
  );
}

export function ContasReceberPage() {
  const canWrite = useCan('financeiro:write');

  const [sp] = useSearchParams();
  const statusInicial = sp.get('status');
  const [status, setStatus] = useState<StatusTitulo | ''>(
    (STATUS_TITULO as readonly string[]).includes(statusInicial ?? '') ? (statusInicial as StatusTitulo) : '',
  );
  const [de, setDe] = useState(sp.get('de') ?? '');
  const [ate, setAte] = useState(sp.get('ate') ?? '');
  const [cliente, setCliente] = useState<ClienteOption | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [baixar, setBaixar] = useState<TituloReceberDTO | null>(null);

  const q = useTitulos({
    page: page + 1,
    pageSize,
    ...(status ? { status } : {}),
    ...(de ? { de } : {}),
    ...(ate ? { ate } : {}),
    ...(cliente ? { clienteId: cliente.id } : {}),
  });

  const rows = q.data?.data ?? [];
  const resumo = q.data?.resumo;
  const total = q.data?.meta.total ?? 0;
  const resetPage = () => setPage(0);

  return (
    <Box data-testid="contas-receber-page">
      <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>
        Contas a receber
      </Typography>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Total label="A vencer" value={formatBRL(resumo?.aVencer)} testid="total-a-vencer" />
        <Total label="Atrasado" value={formatBRL(resumo?.atrasado)} testid="total-atrasado" color="error.main" />
        <Total label="Pago" value={formatBRL(resumo?.pago)} testid="total-pago" color="success.main" />
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ md: 'flex-start' }}>
        <TextField
          select
          size="small"
          label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as StatusTitulo | '');
            resetPage();
          }}
          sx={{ minWidth: 160 }}
          inputProps={{ 'data-testid': 'filtro-status' }}
          SelectProps={{ SelectDisplayProps: { 'data-testid': 'filtro-status-select' } as React.HTMLAttributes<HTMLDivElement> }}
        >
          <MenuItem value="">Todos</MenuItem>
          {STATUS_TITULO.map((s) => (
            <MenuItem key={s} value={s}>
              {STATUS_LABEL[s]}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          type="date"
          label="Vencimento de"
          value={de}
          onChange={(e) => {
            setDe(e.target.value);
            resetPage();
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ 'data-testid': 'filtro-de' }}
        />
        <TextField
          size="small"
          type="date"
          label="Vencimento até"
          value={ate}
          onChange={(e) => {
            setAte(e.target.value);
            resetPage();
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ 'data-testid': 'filtro-ate' }}
        />
        <Box sx={{ minWidth: 260, flex: 1, maxWidth: 360 }}>
          <ClienteSearch
            value={cliente}
            onChange={(c) => {
              setCliente(c);
              resetPage();
            }}
            label="Cliente"
          />
        </Box>
      </Stack>

      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar títulos.')}</Alert> : null}

      <Card sx={{ borderRadius: 3 }}>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" data-testid="titulos-table">
            <TableHead>
              <TableRow>
                <TableCell>Vencimento</TableCell>
                <TableCell>Cliente</TableCell>
                <TableCell>Origem</TableCell>
                <TableCell>Parcela</TableCell>
                <TableCell>Forma</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell align="right">Em aberto</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id} data-testid="titulo-row">
                  <TableCell>{formatDataCalendario(t.vencimento)}</TableCell>
                  <TableCell>
                    {t.cliente ? (
                      <MuiLink component={Link} to={`/clientes/${t.clienteId}`} underline="hover">
                        {t.cliente.nome}
                      </MuiLink>
                    ) : t.vendaId ? (
                      'Consumidor'
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    {t.vendaId ? (
                      <MuiLink component={Link} to={`/balcao/${t.vendaId}`} underline="hover">
                        {t.venda?.numero ?? 'Venda'}
                      </MuiLink>
                    ) : (
                      <MuiLink component={Link} to={`/os/${t.ordemServicoId}`} underline="hover">
                        {t.ordemServico?.numero ?? 'OS'}
                      </MuiLink>
                    )}
                  </TableCell>
                  <TableCell>
                    {t.numeroParcela}/{t.totalParcelas}
                  </TableCell>
                  <TableCell>{t.formaPagamento?.nome ?? '—'}</TableCell>
                  <TableCell align="right">{formatBRL(t.valor)}</TableCell>
                  <TableCell align="right">{formatBRL(t.valorAberto)}</TableCell>
                  <TableCell>
                    <StatusTituloChip status={t.status} />
                  </TableCell>
                  <TableCell align="right">
                    {canWrite && (t.status === 'A_VENCER' || t.status === 'ATRASADO') ? (
                      <Button size="small" onClick={() => setBaixar(t)} data-testid="titulo-baixar-btn">
                        Baixar
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && !q.isLoading ? (
                <TableRow>
                  <TableCell colSpan={9}>
                    <Alert severity="info">Nenhum título encontrado.</Alert>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Box>
        <TablePagination
          component="div"
          count={total}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[10, 20, 50]}
          onPageChange={(_e, p) => setPage(p)}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(0);
          }}
          labelRowsPerPage="Por página"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        />
      </Card>

      <BaixarTituloDialog titulo={baixar} onClose={() => setBaixar(null)} />
    </Box>
  );
}
