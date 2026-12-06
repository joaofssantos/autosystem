import { Alert, Box, Card, CardContent, Chip, CircularProgress, Grid, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, CartesianGrid, Cell, ComposedChart, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CorLlc, IndicadoresDTO, IndicadorMesDTO } from '@oficina/shared';

import { useIndicadores } from '../../hooks/useIndicadores.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL } from '../../lib/money.js';

const COR: Record<CorLlc, { cor: string; rotulo: string }> = {
  ACIMA_MEDIA: { cor: '#2e7d32', rotulo: 'Acima da média' },
  ABAIXO_MEDIA: { cor: '#ed6c02', rotulo: 'Abaixo da média' },
  PREJUIZO: { cor: '#c62828', rotulo: 'Prejuízo' },
};

const pct = (v: string | null | undefined) => (v == null ? '—' : `${v.replace('.', ',')}%`);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;

function Card1(props: { titulo: string; valor: string; dica?: string; testid: string }) {
  return (
    <Card sx={{ borderRadius: 3, height: '100%' }}>
      <CardContent>
        <Typography variant="caption" color="text.secondary">
          {props.titulo}
        </Typography>
        <Typography variant="h5" fontWeight={900} data-testid={props.testid}>
          {props.valor}
        </Typography>
        {props.dica ? (
          <Typography variant="caption" color="text.secondary" display="block" data-testid={`${props.testid}-dica`}>
            {props.dica}
          </Typography>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Cards({ d }: { d: IndicadoresDTO }) {
  const c = d.cards;
  const semMeta = c.objetivo === null;
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6} md={3}>
        <Card1 testid="ind-card-mc" titulo="Margem de contribuição (média/mês)" valor={formatBRL(c.mc.media)} dica={`Soma: ${formatBRL(c.mc.soma)}`} />
      </Grid>
      <Grid item xs={12} sm={6} md={3}>
        <Card1 testid="ind-card-imc" titulo="Índice de margem de contribuição" valor={pct(c.imc)} dica="Margem ÷ recebido" />
      </Grid>
      <Grid item xs={12} sm={6} md={3}>
        <Card1
          testid="ind-card-pe"
          titulo="Ponto de equilíbrio (por mês)"
          valor={c.pe.indefinido ? 'Indefinido' : formatBRL(c.pe.valor)}
          dica={c.pe.indefinido ? 'Precisa de margem de contribuição positiva' : 'Quanto faturar para empatar'}
        />
      </Grid>
      <Grid item xs={12} sm={6} md={3}>
        <Card1
          testid="ind-card-objetivo"
          titulo="Objetivo de faturamento"
          valor={semMeta ? '—' : formatBRL(c.objetivo)}
          dica={semMeta ? 'Defina a meta de lucro em Configurações → Operacional' : `Para ${pct(d.periodo.metaLucroEquipe)} de lucro`}
        />
      </Grid>
      <Grid item xs={12} sm={4}>
        <Card1 testid="ind-card-cf" titulo="Custo variável (% do recebido)" valor={pct(c.pctCf)} />
      </Grid>
      <Grid item xs={12} sm={4}>
        <Card1 testid="ind-card-co" titulo="Custo de operação (% do recebido)" valor={pct(c.pctCo)} />
      </Grid>
      <Grid item xs={12} sm={4}>
        <Card1 testid="ind-card-llc" titulo="Lucro líquido médio (caixa)" valor={formatBRL(c.llcMedio)} />
      </Grid>
    </Grid>
  );
}

function Celula({ v, p }: { v: string | null; p?: string | null }) {
  return (
    <TableCell align="right">
      {formatBRL(v)}
      {p !== undefined ? (
        <Typography component="span" variant="caption" color="text.secondary" display="block">
          {pct(p)}
        </Typography>
      ) : null}
    </TableCell>
  );
}

function LinhaMes({ m }: { m: IndicadorMesDTO }) {
  const cor = m.cor ? COR[m.cor] : null;
  return (
    <TableRow data-testid={`ind-mes-${m.mes}`} data-cor={m.cor ?? ''} data-completo={String(m.completo)} hover>
      <TableCell>
        {nomeMes(m.mes)} {m.completo ? null : <Chip size="small" label="Incompleto" color="warning" data-testid={`ind-incompleto-${m.mes}`} />}
      </TableCell>
      <Celula v={m.recebido} />
      <Celula v={m.ticket} />
      <Celula v={m.cf} p={m.pctCf} />
      <Celula v={m.co} p={m.pctCo} />
      <Celula v={m.despesa} p={m.pctDespesa} />
      <TableCell align="right" sx={{ color: cor?.cor, fontWeight: 700 }} data-testid={`ind-llc-${m.mes}`}>
        {formatBRL(m.llc)}
        <Typography component="span" variant="caption" display="block">
          {pct(m.pctLlc)}
        </Typography>
      </TableCell>
      <TableCell align="right">{m.qtd}</TableCell>
    </TableRow>
  );
}

function Resumo(props: { rotulo: string; testid: string; t: IndicadoresDTO['medias'] }) {
  const { t } = props;
  return (
    <TableRow data-testid={props.testid} sx={{ bgcolor: 'action.hover' }}>
      <TableCell sx={{ fontWeight: 900 }}>{props.rotulo}</TableCell>
      <Celula v={t.recebido} />
      <Celula v={t.ticket} />
      <Celula v={t.cf} p={t.pctCf} />
      <Celula v={t.co} p={t.pctCo} />
      <Celula v={t.despesa} p={t.pctDespesa} />
      <Celula v={t.llc} p={t.pctLlc} />
      <TableCell align="right">{t.qtd == null ? '—' : t.qtd.replace('.', ',')}</TableCell>
    </TableRow>
  );
}

function Grafico({ d }: { d: IndicadoresDTO }) {
  const dados = d.meses.map((m) => ({ mes: nomeMes(m.mes), llc: Number(m.llc), cor: m.cor ? COR[m.cor].cor : '#90a4ae' }));
  const media = d.cards.llcMedio == null ? null : Number(d.cards.llcMedio);
  const pe = d.cards.pe.valor == null ? null : Number(d.cards.pe.valor);
  return (
    <Card sx={{ borderRadius: 3 }} data-testid="ind-grafico">
      <CardContent>
        <Typography fontWeight={900} sx={{ mb: 1 }}>
          Lucro líquido por mês
        </Typography>
        <Box sx={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <ComposedChart data={dados} margin={{ left: 16, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="mes" />
              <YAxis tickFormatter={(v: number) => formatBRL(v)} width={120} />
              <Tooltip formatter={(v: number) => formatBRL(v)} />
              <Legend />
              <Bar dataKey="llc" name="LLC do mês">
                {dados.map((x, i) => (
                  <Cell key={i} fill={x.cor} />
                ))}
              </Bar>
              {media !== null ? <ReferenceLine y={media} stroke="#1565c0" strokeDasharray="6 3" label="Média" /> : null}
              {pe !== null ? <ReferenceLine y={pe} stroke="#6a1b9a" strokeDasharray="2 2" label="PE" /> : null}
            </ComposedChart>
          </ResponsiveContainer>
        </Box>
      </CardContent>
    </Card>
  );
}

export function IndicadoresPage() {
  // `?de=AAAA-MM&ate=AAAA-MM` abre o filtro já preenchido (link direto).
  const [params] = useSearchParams();
  const [de, setDe] = useState(params.get('de') ?? '');
  const [ate, setAte] = useState(params.get('ate') ?? '');
  const q = useIndicadores(de || undefined, ate || undefined);
  const d = q.data;

  return (
    <Stack spacing={2} data-testid="indicadores-page">
      <Typography variant="h5" fontWeight={900}>
        Indicadores
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Regime de caixa, por mês civil. O mês corrente aparece como incompleto e fica fora das médias e somas.
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField size="small" type="month" label="Mês inicial" value={de} onChange={(e) => setDe(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ 'data-testid': 'ind-de' }} />
        <TextField size="small" type="month" label="Mês final" value={ate} onChange={(e) => setAte(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ 'data-testid': 'ind-ate' }} />
      </Stack>

      {q.isLoading ? <CircularProgress /> : null}
      {q.isError ? <Alert severity="error" data-testid="ind-erro">{apiErrorMessage(q.error, 'Erro ao carregar os indicadores.')}</Alert> : null}
      {d?.avisos.map((a) => (
        <Alert key={a} severity="info" data-testid="ind-aviso">
          {a}
        </Alert>
      ))}

      {d ? (
        <>
          <Cards d={d} />
          <Grafico d={d} />
          <Card sx={{ borderRadius: 3, overflowX: 'auto' }}>
            <Table size="small" data-testid="ind-tabela">
              <TableHead>
                <TableRow>
                  <TableCell>Mês</TableCell>
                  <TableCell align="right">Recebido</TableCell>
                  <TableCell align="right">Ticket</TableCell>
                  <TableCell align="right">Custo variável</TableCell>
                  <TableCell align="right">Custo de operação</TableCell>
                  <TableCell align="right">Despesa</TableCell>
                  <TableCell align="right">LLC</TableCell>
                  <TableCell align="right">Qtd</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {d.meses.map((m) => (
                  <LinhaMes key={m.mes} m={m} />
                ))}
                <Resumo rotulo="Média" testid="ind-media" t={d.medias} />
                <Resumo rotulo="Total" testid="ind-total" t={d.somas} />
              </TableBody>
            </Table>
          </Card>
          <Stack direction="row" spacing={2} flexWrap="wrap" data-testid="ind-legenda">
            {Object.entries(COR).map(([k, v]) => (
              <Stack key={k} direction="row" spacing={0.5} alignItems="center">
                <Box sx={{ width: 12, height: 12, bgcolor: v.cor, borderRadius: 0.5 }} />
                <Typography variant="caption">{v.rotulo}</Typography>
              </Stack>
            ))}
          </Stack>
        </>
      ) : null}
    </Stack>
  );
}
