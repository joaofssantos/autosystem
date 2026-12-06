import { Alert, Card, CircularProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { DreLinhaDTO, RegimeDre } from '@oficina/shared';

import { useDreMensal } from '../../hooks/useDreMensal.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { formatBRL } from '../../lib/money.js';

const mesAtualSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
const pct = (v: string | null) => (v == null ? '—' : `${v.replace('.', ',')}%`);
const DESTAQUE = new Set(['RB', 'RL', 'MC', 'resultado']);
const REGIME_ROTULO: Record<RegimeDre, string> = {
  competencia: 'Regime de competência: o que foi faturado e gerado no mês, pago ou não.',
  caixa: 'Regime de caixa: o que foi recebido e pago no mês.',
};

function Linha({ l }: { l: DreLinhaDTO }) {
  const destaque = DESTAQUE.has(l.chave);
  const negativo = l.chave === 'resultado' && Number(l.valor) < 0;
  const forte = l.nivel !== 'categoria';
  return (
    <TableRow
      data-testid={`dre-linha-${l.chave}`}
      data-nivel={l.nivel}
      sx={{ bgcolor: destaque ? 'action.hover' : undefined }}
    >
      <TableCell sx={{ pl: 2 + l.profundidade * 3, fontWeight: forte ? 900 : 400 }}>{l.rotulo}</TableCell>
      <TableCell
        align="right"
        data-testid={`dre-valor-${l.chave}`}
        sx={{ fontWeight: forte ? 900 : 400, color: negativo ? 'error.main' : undefined }}
        data-negativo={negativo ? 'true' : undefined}
      >
        {formatBRL(l.valor)}
      </TableCell>
      <TableCell align="right" sx={{ color: 'text.secondary' }} data-testid={`dre-pct-${l.chave}`}>
        {pct(l.pct)}
      </TableCell>
    </TableRow>
  );
}

export function DrePage() {
  const mesMax = mesAtualSP();
  const [params] = useSearchParams();
  const [mes, setMes] = useState(params.get('mes') ?? mesMax);
  const [regime, setRegime] = useState<RegimeDre>(params.get('regime') === 'caixa' ? 'caixa' : 'competencia');
  const mesValido = /^\d{4}-\d{2}$/.test(mes) && mes <= mesMax;
  const q = useDreMensal(mesValido ? mes : mesMax, regime);
  const d = q.data;

  return (
    <Stack spacing={2} data-testid="dre-page">
      <Typography variant="h5" fontWeight={900}>
        DRE
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
        <TextField
          size="small"
          type="month"
          label="Mês de referência"
          value={mes}
          onChange={(e) => setMes(e.target.value)}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: mesMax, 'data-testid': 'dre-mes' }}
          error={!mesValido}
          helperText={mesValido ? undefined : 'Informe um mês até o corrente.'}
        />
        <ToggleButtonGroup size="small" exclusive value={regime} onChange={(_e, v: RegimeDre | null) => v && setRegime(v)} aria-label="Regime">
          <ToggleButton value="competencia" data-testid="dre-regime-competencia">
            Competência
          </ToggleButton>
          <ToggleButton value="caixa" data-testid="dre-regime-caixa">
            Caixa
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <Typography variant="body2" color="text.secondary" data-testid="dre-regime-ativo" data-regime={regime}>
        {REGIME_ROTULO[regime]}
      </Typography>

      {q.isLoading ? <CircularProgress /> : null}
      {q.isError ? <Alert severity="error" data-testid="dre-erro">{apiErrorMessage(q.error, 'Erro ao carregar o DRE.')}</Alert> : null}
      {d?.avisos.map((a) => (
        <Alert key={a.codigo} severity={a.codigo === 'CATEGORIAS_SEM_GRUPO' || a.codigo.startsWith('ALIQUOTA') ? 'warning' : 'info'} data-testid={`dre-aviso-${a.codigo}`}>
          {a.mensagem}{' '}
          {a.link ? (
            <Link to={a.link} data-testid={`dre-aviso-link-${a.codigo}`}>
              Resolver
            </Link>
          ) : null}
        </Alert>
      ))}

      {d ? (
        <Card sx={{ borderRadius: 3, overflowX: 'auto' }}>
          <Table size="small" data-testid="dre-tabela" data-regime={d.regime} data-mes={d.mes}>
            <TableHead>
              <TableRow>
                <TableCell>Linha</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell align="right">% da receita bruta</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {d.linhas.map((l) => (
                <Linha key={l.chave} l={l} />
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
    </Stack>
  );
}
