import { ChevronLeft, ChevronRight } from '@mui/icons-material';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  IconButton,
  Link as MuiLink,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Link, useSearchParams } from 'react-router-dom';
import { VisaoFinanceiraQuerySchema, type VisaoFinanceiraDTO, type VisaoLadoDTO } from '@oficina/shared';

import { useVisaoFinanceira } from '../../hooks/useVisao.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL, formatDataCalendario } from '../../lib/money.js';

function vizinho(mes: string, passo: number) {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(ano, m - 1 + passo, 1)).toISOString().slice(0, 7);
}

function nomeDoMes(mes: string) {
  const nome = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${mes}-01T00:00:00.000Z`),
  );
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

const negativo = (v: string) => v.startsWith('-');

function Valor(props: { label: string; value: string; testid: string; color?: string; to?: string; dica?: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {props.label}
      </Typography>
      <Typography variant="h6" fontWeight={900} color={props.color} data-testid={props.testid}>
        {formatBRL(props.value)}
      </Typography>
      {props.dica ? (
        <Typography variant="caption" color="text.secondary" display="block" data-testid={`${props.testid}-dica`}>
          {props.dica}
        </Typography>
      ) : null}
      {props.to ? (
        <MuiLink component={Link} to={props.to} variant="caption" data-testid={`${props.testid}-link`}>
          ver lista
        </MuiLink>
      ) : null}
    </Box>
  );
}

function Lado(props: {
  titulo: string;
  realizadoLabel: string;
  realizadoDica: string;
  mesCorrente: boolean;
  prefixo: 'receber' | 'pagar';
  lista: string;
  dados: VisaoLadoDTO;
  de: string;
  ate: string;
}) {
  const { dados, prefixo } = props;
  const filtrada = (status: 'ATRASADO' | 'A_VENCER') => `${props.lista}?status=${status}&de=${props.de}&ate=${props.ate}`;
  // No mês corrente as atrasadas incluem meses anteriores, então a lista não filtra por data.
  const atrasadas = props.mesCorrente ? `${props.lista}?status=ATRASADO` : filtrada('ATRASADO');
  return (
    <Card sx={{ borderRadius: 3, flex: 1 }} data-testid={`visao-${prefixo}`}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
          {props.titulo}
        </Typography>
        <Stack direction="row" spacing={3} useFlexGap flexWrap="wrap">
          <Valor
            label="Atrasadas"
            value={dados.atrasadas}
            testid={`visao-${prefixo}-atrasadas`}
            color="error.main"
            to={atrasadas}
            dica={
              props.mesCorrente
                ? `Deste mês: ${formatBRL(dados.atrasadasNoMes)} · De meses anteriores: ${formatBRL(dados.atrasadasAnteriores)}`
                : undefined
            }
          />
          <Valor label="Próximas" value={dados.proximas} testid={`visao-${prefixo}-proximas`} to={filtrada('A_VENCER')} />
          <Valor label={props.realizadoLabel} value={dados.realizado} testid={`visao-${prefixo}-realizado`} color="success.main" dica={props.realizadoDica} />
        </Stack>

        {dados.listaAtrasadas.length ? (
          <>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
              {dados.qtdAtrasadas > dados.listaAtrasadas.length
                ? `Mais antigas em atraso (${dados.listaAtrasadas.length} de ${dados.qtdAtrasadas})`
                : `Em atraso (${dados.qtdAtrasadas})`}
            </Typography>
            <List dense disablePadding>
              {dados.listaAtrasadas.map((t) => (
                <ListItemButton key={t.id} component={Link} to={atrasadas} data-testid={`visao-${prefixo}-item`}>
                  <ListItemText primary={t.descricao} secondary={`Venceu em ${formatDataCalendario(t.vencimento)}`} />
                  <Typography variant="body2" fontWeight={700}>
                    {formatBRL(t.valorAberto)}
                  </Typography>
                </ListItemButton>
              ))}
            </List>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Contas({ v }: { v: VisaoFinanceiraDTO }) {
  const semConta = Number(v.semConta.entradas) !== 0 || Number(v.semConta.saidas) !== 0;
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={800}>
          Saldo por conta
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Saldo atual: saldo inicial + recebimentos − pagamentos registrados (não muda com o mês escolhido).
        </Typography>
        <Typography variant="caption" color="text.secondary" display="block">
          Tarifas das formas de pagamento não são descontadas do saldo.
        </Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" data-testid="visao-contas">
            <TableHead>
              <TableRow>
                <TableCell>Conta</TableCell>
                <TableCell align="right">Saldo inicial</TableCell>
                <TableCell align="right">Entradas</TableCell>
                <TableCell align="right">Saídas</TableCell>
                <TableCell align="right">Saldo</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {v.contas.map((c) => (
                <TableRow key={c.id} data-testid="visao-conta-row">
                  <TableCell>
                    {c.nome} {c.removida ? <Chip size="small" label="Removida" /> : null}
                  </TableCell>
                  <TableCell align="right">{formatBRL(c.saldoInicial)}</TableCell>
                  <TableCell align="right">{formatBRL(c.entradas)}</TableCell>
                  <TableCell align="right">{formatBRL(c.saidas)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, color: negativo(c.saldo) ? 'error.main' : undefined }}>
                    {formatBRL(c.saldo)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell colSpan={4} sx={{ fontWeight: 800 }}>
                  Total geral
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }} data-testid="visao-saldo-total">
                  {formatBRL(v.saldoTotal)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Box>
        {semConta ? (
          <Alert severity="warning" sx={{ mt: 2 }} data-testid="visao-sem-conta">
            Há baixas sem conta informada, fora dos saldos acima: recebido {formatBRL(v.semConta.entradas)}, pago{' '}
            {formatBRL(v.semConta.saidas)}.
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function VisaoPage() {
  const [sp, setSp] = useSearchParams();
  const pedido = VisaoFinanceiraQuerySchema.safeParse({ mes: sp.get('mes') ?? undefined });
  const mesPedido = pedido.success ? pedido.data.mes : undefined;
  const q = useVisaoFinanceira(mesPedido);
  const v = q.data;
  const mes = mesPedido ?? v?.mes;

  return (
    <Box data-testid="visao-page">
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} sx={{ mb: 2 }} spacing={1}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Visão financeira
        </Typography>
        <Stack direction="row" alignItems="center">
          <IconButton aria-label="Mês anterior" disabled={!mes} onClick={() => setSp({ mes: vizinho(mes!, -1) })}>
            <ChevronLeft />
          </IconButton>
          <Typography fontWeight={700} sx={{ minWidth: 170, textAlign: 'center' }} data-testid="visao-mes">
            {mes ? nomeDoMes(mes) : '…'}
          </Typography>
          <IconButton aria-label="Próximo mês" disabled={!mes} onClick={() => setSp({ mes: vizinho(mes!, 1) })}>
            <ChevronRight />
          </IconButton>
        </Stack>
      </Stack>

      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar a visão financeira.')}</Alert> : null}
      {q.isLoading ? <CircularProgress /> : null}

      {v ? (
        <Stack spacing={2}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary">
                Resultado previsto do mês: (recebido + a receber) − (pago + a pagar)
              </Typography>
              <Typography
                variant="h4"
                fontWeight={900}
                color={negativo(v.resultadoPrevisto) ? 'error.main' : 'success.main'}
                data-testid="visao-resultado"
              >
                {formatBRL(v.resultadoPrevisto)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Considera só o mês escolhido: atrasos de meses anteriores não entram.
              </Typography>
            </CardContent>
          </Card>
          <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2}>
            <Lado titulo="A receber" realizadoLabel="Recebido no mês (caixa)" realizadoDica="Conta pela data do pagamento." mesCorrente={v.mes === v.hoje.slice(0, 7)} prefixo="receber" lista="/financeiro/contas-receber" dados={v.receber} de={v.de} ate={v.ate} />
            <Lado titulo="A pagar" realizadoLabel="Pago no mês (caixa)" realizadoDica="Conta pela data do pagamento, incluindo juros/desconto." mesCorrente={v.mes === v.hoje.slice(0, 7)} prefixo="pagar" lista="/financeiro/contas-pagar" dados={v.pagar} de={v.de} ate={v.ate} />
          </Stack>
          <Contas v={v} />
        </Stack>
      ) : null}
    </Box>
  );
}
