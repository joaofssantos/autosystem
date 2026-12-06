import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Link as MuiLink,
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
import { Add } from '@mui/icons-material';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SITUACOES_VENDA, type SituacaoVenda } from '@oficina/shared';

import { useCriarVenda, useVendas } from '../../hooks/useBalcao.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL } from '../../lib/money.js';
import { useCan } from '../../lib/permissions.js';

export const SITUACAO_LABEL: Record<SituacaoVenda, string> = {
  RASCUNHO: 'Rascunho',
  FINALIZADA: 'Finalizada',
  CANCELADA: 'Cancelada',
};
const SITUACAO_COR: Record<SituacaoVenda, 'default' | 'success' | 'error'> = {
  RASCUNHO: 'default',
  FINALIZADA: 'success',
  CANCELADA: 'error',
};

export function SituacaoVendaChip(props: { situacao: SituacaoVenda }) {
  return <Chip size="small" label={SITUACAO_LABEL[props.situacao]} color={SITUACAO_COR[props.situacao]} data-testid="venda-situacao" />;
}

const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function BalcaoListPage() {
  const canWrite = useCan('balcao:write');
  const navigate = useNavigate();
  const [situacao, setSituacao] = useState<SituacaoVenda | ''>('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const criar = useCriarVenda();

  const q = useVendas({
    page: page + 1,
    pageSize,
    ...(situacao ? { situacao } : {}),
    ...(de ? { de } : {}),
    ...(ate ? { ate } : {}),
  });
  const rows = q.data?.data ?? [];

  const novaVenda = async () => {
    const r = await criar.mutateAsync({});
    navigate(`/balcao/${r.data.id}`);
  };

  return (
    <Box data-testid="balcao-page">
      <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Balcão
        </Typography>
        {canWrite ? (
          <Button variant="contained" startIcon={<Add />} onClick={novaVenda} disabled={criar.isPending}>
            Nova venda
          </Button>
        ) : null}
      </Stack>
      {criar.isError ? <Alert severity="error">{apiErrorMessage(criar.error)}</Alert> : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Card sx={{ borderRadius: 3, flex: 1 }}>
          <CardContent>
            <Typography variant="caption" color="text.secondary">
              Vendas no filtro
            </Typography>
            <Typography variant="h6" fontWeight={900} data-testid="balcao-total-qtd">
              {q.data?.totais.quantidade ?? 0}
            </Typography>
          </CardContent>
        </Card>
        <Card sx={{ borderRadius: 3, flex: 1 }}>
          <CardContent>
            <Typography variant="caption" color="text.secondary">
              Total
            </Typography>
            <Typography variant="h6" fontWeight={900} data-testid="balcao-total-valor">
              {formatBRL(q.data?.totais.total)}
            </Typography>
          </CardContent>
        </Card>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField
          select
          size="small"
          label="Situação"
          value={situacao}
          onChange={(e) => {
            setSituacao(e.target.value as SituacaoVenda | '');
            setPage(0);
          }}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">Todas</MenuItem>
          {SITUACOES_VENDA.map((s) => (
            <MenuItem key={s} value={s}>
              {SITUACAO_LABEL[s]}
            </MenuItem>
          ))}
        </TextField>
        <TextField size="small" type="date" label="De" InputLabelProps={{ shrink: true }} value={de} onChange={(e) => setDe(e.target.value)} />
        <TextField size="small" type="date" label="Até" InputLabelProps={{ shrink: true }} value={ate} onChange={(e) => setAte(e.target.value)} />
      </Stack>

      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar vendas.')}</Alert> : null}

      <Card sx={{ borderRadius: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Número</TableCell>
              <TableCell>Data</TableCell>
              <TableCell>Cliente</TableCell>
              <TableCell>Responsável</TableCell>
              <TableCell>Situação</TableCell>
              <TableCell align="right">Total</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((v) => (
              <TableRow key={v.id} hover data-testid="venda-row">
                <TableCell>
                  <MuiLink component={Link} to={`/balcao/${v.id}`} underline="hover">
                    {v.numero}
                  </MuiLink>
                </TableCell>
                <TableCell>{dataHora.format(new Date(v.dataVenda))}</TableCell>
                <TableCell>{v.cliente?.nome ?? 'Consumidor'}</TableCell>
                <TableCell>{v.responsavel?.nome ?? '—'}</TableCell>
                <TableCell>
                  <SituacaoVendaChip situacao={v.situacao} />
                </TableCell>
                <TableCell align="right">{formatBRL(v.total)}</TableCell>
              </TableRow>
            ))}
            {!q.isLoading && rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6}>Nenhuma venda encontrada.</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={q.data?.meta.total ?? 0}
          page={page}
          rowsPerPage={pageSize}
          onPageChange={(_e, p) => setPage(p)}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(0);
          }}
          labelRowsPerPage="Por página"
        />
      </Card>
    </Box>
  );
}
