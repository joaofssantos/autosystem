import { Add } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import type { PagamentoOsDTO, TituloReceberDTO } from '@oficina/shared';

import { usePagamentosDaOs } from '../../../hooks/useFinanceiro.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL, formatDataCalendario } from '../../../lib/money.js';
import { useCan } from '../../../lib/permissions.js';
import { BaixarTituloDialog } from '../../financeiro/components/BaixarTituloDialog.js';
import { StatusTituloChip } from '../../financeiro/components/StatusTituloChip.js';
import { EstornarPagamentoDialog } from './EstornarPagamentoDialog.js';
import { LancarPagamentoDialog } from './LancarPagamentoDialog.js';

function Resumo(props: { label: string; value: string; testid: string; color?: string }) {
  return (
    <Box sx={{ minWidth: 140 }}>
      <Typography variant="caption" color="text.secondary">
        {props.label}
      </Typography>
      <Typography variant="subtitle1" fontWeight={900} color={props.color} data-testid={props.testid}>
        {props.value}
      </Typography>
    </Box>
  );
}

export function OsPagamentosTab(props: { osId: string }) {
  const q = usePagamentosDaOs(props.osId);
  const canWrite = useCan('financeiro:write');
  const canEstornar = useCan('financeiro:estornar');

  const [lancarOpen, setLancarOpen] = useState(false);
  const [baixar, setBaixar] = useState<TituloReceberDTO | null>(null);
  const [estornar, setEstornar] = useState<PagamentoOsDTO | null>(null);

  if (q.isLoading) return <Alert severity="info">Carregando pagamentos...</Alert>;
  if (q.isError || !q.data) return <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar pagamentos.')}</Alert>;

  const { resumo, pagamentos } = q.data.data;
  const ativos = pagamentos.filter((p) => p.status === 'ATIVO');
  const titulos = ativos
    .flatMap((p) => p.titulos.map((t) => ({ ...t, formaPagamento: t.formaPagamento ?? p.formaPagamento })))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numeroParcela - b.numeroParcela);

  return (
    <Stack spacing={2} data-testid="os-pagamentos-tab">
      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" sx={{ mb: 1 }} spacing={1}>
            <Typography variant="subtitle1" fontWeight={900} sx={{ flex: 1 }}>
              Resumo
            </Typography>
            {resumo.faturada ? <Chip size="small" color="success" label="Total lançado" data-testid="os-faturada" /> : null}
            {canWrite ? (
              <Button variant="contained" startIcon={<Add />} onClick={() => setLancarOpen(true)} data-testid="lancar-pagamento-btn">
                Lançar pagamento
              </Button>
            ) : null}
          </Stack>
          <Stack direction="row" useFlexGap flexWrap="wrap" spacing={3}>
            <Resumo label="Total da OS" value={formatBRL(resumo.totalOs)} testid="resumo-total" />
            <Resumo label="Lançado" value={formatBRL(resumo.totalLancado)} testid="resumo-lancado" />
            <Resumo label="Saldo a lançar" value={formatBRL(resumo.saldoALancar)} testid="resumo-saldo" />
            <Resumo label="Recebido" value={formatBRL(resumo.recebido)} testid="resumo-recebido" color="success.main" />
            <Resumo label="Em aberto" value={formatBRL(resumo.emAberto)} testid="resumo-em-aberto" />
            <Resumo label="Atrasado" value={formatBRL(resumo.atrasado)} testid="resumo-atrasado" color="error.main" />
          </Stack>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
            Títulos (parcelas)
          </Typography>
          {titulos.length === 0 ? (
            <Alert severity="info">Nenhum título. Lance um pagamento para gerar as parcelas.</Alert>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" data-testid="os-titulos-table">
                <TableHead>
                  <TableRow>
                    <TableCell>Parcela</TableCell>
                    <TableCell>Forma</TableCell>
                    <TableCell>Vencimento</TableCell>
                    <TableCell align="right">Valor</TableCell>
                    <TableCell align="right">Pago</TableCell>
                    <TableCell align="right">Em aberto</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Ações</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {titulos.map((t) => (
                    <TableRow key={t.id} data-testid="titulo-row">
                      <TableCell>
                        {t.numeroParcela}/{t.totalParcelas}
                      </TableCell>
                      <TableCell>{t.formaPagamento?.nome ?? '—'}</TableCell>
                      <TableCell>{formatDataCalendario(t.vencimento)}</TableCell>
                      <TableCell align="right">{formatBRL(t.valor)}</TableCell>
                      <TableCell align="right">{formatBRL(t.valorPago)}</TableCell>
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
                </TableBody>
              </Table>
            </Box>
          )}
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
            Pagamentos lançados
          </Typography>
          {pagamentos.length === 0 ? (
            <Alert severity="info">Nenhum pagamento lançado.</Alert>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" data-testid="os-pagamentos-table">
                <TableHead>
                  <TableRow>
                    <TableCell>Data</TableCell>
                    <TableCell>Forma</TableCell>
                    <TableCell align="right">Valor</TableCell>
                    <TableCell align="right">Parcelas</TableCell>
                    <TableCell align="right">Tarifa</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Ações</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pagamentos.map((p) => (
                    <TableRow key={p.id} data-testid="pagamento-row">
                      <TableCell>{formatDataCalendario(p.efetuadoEm)}</TableCell>
                      <TableCell>{p.formaPagamento.nome}</TableCell>
                      <TableCell align="right">{formatBRL(p.valor)}</TableCell>
                      <TableCell align="right">{p.parcelas}x</TableCell>
                      <TableCell align="right">{formatBRL(p.tarifaValor)}</TableCell>
                      <TableCell>
                        {p.status === 'ESTORNADO' ? (
                          <Chip size="small" label="Estornado" title={p.motivoEstorno ?? undefined} />
                        ) : (
                          <Chip size="small" color="primary" variant="outlined" label="Ativo" />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {canEstornar && p.status === 'ATIVO' ? (
                          <Button size="small" color="error" onClick={() => setEstornar(p)} data-testid="pagamento-estornar-btn">
                            Estornar
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </CardContent>
      </Card>

      <LancarPagamentoDialog open={lancarOpen} osId={props.osId} saldoALancar={resumo.saldoALancar} onClose={() => setLancarOpen(false)} />
      <BaixarTituloDialog titulo={baixar} onClose={() => setBaixar(null)} />
      <EstornarPagamentoDialog osId={props.osId} pagamento={estornar} onClose={() => setEstornar(null)} />
    </Stack>
  );
}
