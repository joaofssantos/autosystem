import { Add } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { STATUS_TITULO, type StatusTitulo, type TituloPagarDTO } from '@oficina/shared';

import { useCategorias, useTitulosPagar } from '../../hooks/usePagar.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL, formatDataCalendario } from '../../lib/money.js';
import { useCan } from '../../lib/permissions.js';
import { BaixarPagarDialog } from './components/BaixarPagarDialog.js';
import { DetalhePagarDialog } from './components/DetalhePagarDialog.js';
import { LancarDespesaDialog } from './components/LancarDespesaDialog.js';
import { StatusTituloChip } from './components/StatusTituloChip.js';

const STATUS_LABEL: Record<StatusTitulo, string> = { A_VENCER: 'A vencer', ATRASADO: 'Atrasado', PAGO: 'Pago', CANCELADO: 'Cancelado' };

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

function parcela(t: TituloPagarDTO) {
  if (t.totalParcelas === 1) return 'Única';
  return t.totalParcelas ? `${t.numeroParcela}/${t.totalParcelas}` : `${t.numeroParcela} (recorrente)`;
}

export function ContasPagarPage() {
  const canWrite = useCan('financeiro:write');
  const categorias = useCategorias();
  // Filtros iniciais pela URL (links da Visão financeira).
  const [sp] = useSearchParams();
  const [status, setStatus] = useState<StatusTitulo | ''>(STATUS_TITULO.find((s) => s === sp.get('status')) ?? '');
  const [categoriaId, setCategoriaId] = useState('');
  const [de, setDe] = useState(sp.get('de') ?? '');
  const [ate, setAte] = useState(sp.get('ate') ?? '');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [nova, setNova] = useState(false);
  const [baixar, setBaixar] = useState<TituloPagarDTO | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null);

  const q = useTitulosPagar({
    page: page + 1,
    pageSize,
    ...(status ? { status } : {}),
    ...(categoriaId ? { categoriaId } : {}),
    ...(de ? { de } : {}),
    ...(ate ? { ate } : {}),
  });
  const rows = q.data?.data ?? [];
  const resumo = q.data?.resumo;

  const filtro = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };

  return (
    <Box data-testid="contas-pagar-page">
      <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Contas a pagar
        </Typography>
        {canWrite ? (
          <Button variant="contained" startIcon={<Add />} onClick={() => setNova(true)} data-testid="despesa-nova">
            Nova despesa
          </Button>
        ) : null}
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Total label="A vencer" value={formatBRL(resumo?.aVencer)} testid="pagar-total-a-vencer" />
        <Total label="Atrasado" value={formatBRL(resumo?.atrasado)} testid="pagar-total-atrasado" color="error.main" />
        <Total label="Pago" value={formatBRL(resumo?.pago)} testid="pagar-total-pago" color="success.main" />
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select size="small" label="Status" value={status} onChange={(e) => filtro(setStatus)(e.target.value as StatusTitulo | '')} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todos</MenuItem>
          {STATUS_TITULO.map((s) => (
            <MenuItem key={s} value={s}>
              {STATUS_LABEL[s]}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Categoria" value={categoriaId} onChange={(e) => filtro(setCategoriaId)(e.target.value)} sx={{ minWidth: 220 }}>
          <MenuItem value="">Todas</MenuItem>
          {(categorias.data?.data ?? [])
            .filter((c) => c.tipo === 'DESPESA')
            .map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.titulo}
              </MenuItem>
            ))}
        </TextField>
        <TextField size="small" type="date" label="Vencimento de" value={de} onChange={(e) => filtro(setDe)(e.target.value)} InputLabelProps={{ shrink: true }} />
        <TextField size="small" type="date" label="Vencimento até" value={ate} onChange={(e) => filtro(setAte)(e.target.value)} InputLabelProps={{ shrink: true }} />
      </Stack>

      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar as contas a pagar.')}</Alert> : null}

      <Card sx={{ borderRadius: 3 }}>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Vencimento</TableCell>
                <TableCell>Descrição</TableCell>
                <TableCell>Categoria</TableCell>
                <TableCell>Fornecedor</TableCell>
                <TableCell>Parcela</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell align="right">Em aberto</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id} data-testid="pagar-row">
                  <TableCell>{formatDataCalendario(t.vencimento)}</TableCell>
                  <TableCell>{t.descricao}</TableCell>
                  <TableCell>
                    <Chip size="small" variant="outlined" label={t.categoria.titulo} sx={{ borderColor: t.categoria.cor }} />
                  </TableCell>
                  <TableCell>{t.fornecedor?.nome ?? '—'}</TableCell>
                  <TableCell>{parcela(t)}</TableCell>
                  <TableCell align="right">{formatBRL(t.valor)}</TableCell>
                  <TableCell align="right">{formatBRL(t.valorAberto)}</TableCell>
                  <TableCell>
                    <StatusTituloChip status={t.status} />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {canWrite && t.situacao === 'ABERTO' ? (
                      <Button size="small" onClick={() => setBaixar(t)} data-testid="pagar-baixar-btn">
                        Baixar
                      </Button>
                    ) : null}
                    <Button size="small" color="inherit" onClick={() => setDetalhe(t.id)} data-testid="pagar-detalhes-btn">
                      Detalhes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && !q.isLoading ? (
                <TableRow>
                  <TableCell colSpan={9}>
                    <Alert severity="info">Nenhuma conta a pagar encontrada.</Alert>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Box>
        <TablePagination
          component="div"
          count={q.data?.meta.total ?? 0}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[20, 50, 100]}
          onPageChange={(_e, p) => setPage(p)}
          onRowsPerPageChange={(e) => filtro(setPageSize)(Number(e.target.value))}
          labelRowsPerPage="Por página"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
          SelectProps={{ SelectDisplayProps: { 'data-testid': 'pagar-por-pagina' } as React.HTMLAttributes<HTMLDivElement> }}
        />
      </Card>

      <LancarDespesaDialog open={nova} onClose={() => setNova(false)} />
      {baixar ? <BaixarPagarDialog key={baixar.id} titulo={baixar} onClose={() => setBaixar(null)} /> : null}
      {detalhe ? <DetalhePagarDialog id={detalhe} onClose={() => setDetalhe(null)} /> : null}
    </Box>
  );
}
