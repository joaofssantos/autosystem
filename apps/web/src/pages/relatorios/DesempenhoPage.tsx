import { Alert, Box, Button, Card, CardContent, CircularProgress, Grid, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { DesempenhoDTO } from '@oficina/shared';

import { useDesempenho } from '../../hooks/useDesempenho.js';
import { useCan } from '../../lib/permissions.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL } from '../../lib/money.js';
import { CalendarioUtilEditor } from './components/CalendarioUtilEditor.js';

const mesAtualSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
const somaMes = (mes: string, n: number) => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const idx = a * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
};
const pct = (v: string | null | undefined) => (v == null ? '—' : `${v.replace('.', ',')}%`);
const num = (v: string | null | undefined) => (v == null ? '—' : v.replace('.', ','));

function Indicador(props: { titulo: string; valor: string; comparacao: string; testid: string; children?: React.ReactNode }) {
  return (
    <Card sx={{ borderRadius: 3, height: '100%' }}>
      <CardContent>
        <Typography variant="caption" color="text.secondary">
          {props.titulo}
        </Typography>
        <Typography variant="h4" fontWeight={900} data-testid={props.testid}>
          {props.valor}
        </Typography>
        {props.children}
        <Typography variant="caption" color="text.secondary" display="block" data-testid={`${props.testid}-comparacao`}>
          {props.comparacao}
        </Typography>
      </CardContent>
    </Card>
  );
}

function Painel({ d }: { d: DesempenhoDTO }) {
  const perf = d.performancePct == null ? null : Number(d.performancePct);
  return (
    <Stack spacing={2} data-testid="desempenho-painel">
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6} md={3}>
          <Indicador
            testid="desempenho-performance"
            titulo="Performance (recebido ÷ esperado até hoje)"
            valor={pct(d.performancePct)}
            comparacao={`Recebido ${formatBRL(d.recebido)} · esperado ${formatBRL(d.esperado)}`}
          >
            <LinearProgress
              variant="determinate"
              value={perf == null ? 0 : Math.min(100, Math.max(0, perf))}
              color={perf != null && perf >= 100 ? 'success' : 'warning'}
              sx={{ my: 1, height: 8, borderRadius: 4 }}
              data-testid="desempenho-barra"
            />
          </Indicador>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Indicador
            testid="desempenho-cf"
            titulo="Custo com fornecedor (% do recebido)"
            valor={pct(d.custoFornecedor?.pct)}
            comparacao={`Médio dos meses completos: ${pct(d.custoFornecedor?.medio)}`}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Indicador
            testid="desempenho-qtd"
            titulo="Quantidade (média diária)"
            valor={`${d.quantidade?.qtd ?? 0} · ${num(d.quantidade?.mediaDiaria)}/dia`}
            comparacao={`Média diária histórica: ${num(d.quantidade?.mediaHistorica)}`}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Indicador
            testid="desempenho-ticket"
            titulo="Ticket"
            valor={formatBRL(d.ticket?.valor)}
            comparacao={`Ticket médio: ${formatBRL(d.ticket?.medio)}`}
          />
        </Grid>
      </Grid>
      <Grid container spacing={2}>
        {[
          ['desempenho-alvo', d.alvo?.origem === 'PE' ? 'Alvo do mês (ponto de equilíbrio)' : 'Alvo do mês (objetivo)', formatBRL(d.alvo?.valor)],
          ['desempenho-meta-diaria', 'Meta diária', formatBRL(d.metaDiaria)],
          ['desempenho-projecao', 'Projeção do mês', formatBRL(d.projecao)],
          ['desempenho-dias', 'Dias úteis (decorridos/total)', `${d.diasUteis?.decorridos ?? 0}/${d.diasUteis?.total ?? 0}`],
        ].map(([testid, titulo, valor]) => (
          <Grid item xs={12} sm={6} md={3} key={testid}>
            <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  {titulo}
                </Typography>
                <Typography variant="h6" fontWeight={900} data-testid={testid}>
                  {valor}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}

export function DesempenhoPage() {
  const podeVer = useCan('custo:ver'); // a mesma permissão da API: sem ela, nem consulta (evita o alerta de erro 403)
  const podeEditar = useCan('config:indicadores');
  const mesCorrente = mesAtualSP();
  const mesMax = somaMes(mesCorrente, 1);
  const [mes, setMes] = useState(mesCorrente);
  const [editando, setEditando] = useState(false);
  const mesValido = /^\d{4}-\d{2}$/.test(mes) && mes <= mesMax;
  const q = useDesempenho(mesValido ? mes : mesCorrente, podeVer);
  const d = q.data;

  if (!podeVer) {
    return (
      <Stack spacing={2} data-testid="desempenho-page">
        <Typography variant="h5" fontWeight={900}>
          Desempenho
        </Typography>
        <Alert severity="info" data-testid="desempenho-sem-permissao">
          Você não tem permissão para ver o desempenho do mês. Fale com o dono da oficina se precisar deste acesso.
        </Alert>
      </Stack>
    );
  }

  return (
    <Stack spacing={2} data-testid="desempenho-page">
      <Typography variant="h5" fontWeight={900}>
        Desempenho
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
        <TextField
          size="small"
          type="month"
          label="Mês"
          value={mes}
          onChange={(e) => {
            setMes(e.target.value);
            setEditando(false);
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: mesMax, 'data-testid': 'desempenho-mes' }}
          error={!mesValido}
          helperText={mesValido ? undefined : 'Informe um mês até o próximo.'}
        />
        {podeEditar && d?.calendarioInformado ? (
          <Button variant="outlined" onClick={() => setEditando((v) => !v)} data-testid="desempenho-editar-calendario">
            {editando ? 'Fechar calendário' : 'Editar dias úteis'}
          </Button>
        ) : null}
      </Stack>

      {q.isLoading ? <CircularProgress size={24} /> : null}
      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar o desempenho.')}</Alert> : null}

      {d && !d.calendarioInformado ? (
        <Alert
          severity="info"
          data-testid="desempenho-convite"
        >
          Indique os dias úteis do mês para ver o desempenho. Só esta tela depende do calendário; o resto do sistema continua igual.
        </Alert>
      ) : null}

      {d?.calendarioInformado ? <Painel d={d} /> : null}

      {d && d.avisos.length > 0 && d.calendarioInformado ? (
        <Box data-testid="desempenho-avisos">
          {d.avisos.map((a) => (
            <Alert key={a} severity="warning" sx={{ mb: 1 }}>
              {a}
            </Alert>
          ))}
        </Box>
      ) : null}

      {podeEditar && (editando || (d && !d.calendarioInformado)) ? <CalendarioUtilEditor mes={mes} onSalvo={() => setEditando(false)} /> : null}
    </Stack>
  );
}
