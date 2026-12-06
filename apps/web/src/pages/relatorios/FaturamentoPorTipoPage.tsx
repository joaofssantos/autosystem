import { Alert, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { useState } from 'react';

import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';
import { useFaturamentoPorTipo } from '../../hooks/useRelatorios.js';
import { RelatorioLayout } from './components/RelatorioLayout.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  return { periodo: 'personalizado', de, ate: now.toISOString() };
}

const brl = (v: string) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** W3-B / D-W3B-5: quantidade de OS e total faturado por tipo no período (mesma regra de data do faturamento; sem custo). */
export function FaturamentoPorTipoPage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const de = periodo.de ?? new Date(Date.now() - 30 * 864e5).toISOString();
  const ate = periodo.ate ?? new Date().toISOString();
  const q = useFaturamentoPorTipo({ de, ate });
  const dados = q.data?.data;

  return (
    <RelatorioLayout title="Faturamento por tipo de OS" periodo={periodo} onPeriodoChange={setPeriodo} exportTipo="faturamento-tipo" exportFiltros={{ de, ate }}>
      {q.isError ? <Alert severity="error">Erro ao carregar o faturamento por tipo.</Alert> : null}
      <TableContainer component={Paper} variant="outlined">
        <Table size="small" data-testid="tabela-faturamento-tipo">
          <TableHead>
            <TableRow>
              <TableCell>Tipo</TableCell>
              <TableCell align="right">OS</TableCell>
              <TableCell align="right">Total faturado</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(dados?.linhas ?? []).map((l) => (
              <TableRow key={l.tipoId ?? 'sem-tipo'} data-testid={`linha-tipo-${l.nome}`}>
                <TableCell>
                  {l.nome}
                  {l.ativo === false ? ' (inativo)' : ''}
                </TableCell>
                <TableCell align="right">{l.quantidade}</TableCell>
                <TableCell align="right">{brl(l.total)}</TableCell>
              </TableRow>
            ))}
            {dados && dados.linhas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3}>
                  <Typography variant="body2" color="text.secondary">
                    Nenhuma OS faturada ou entregue no período.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : null}
            {dados ? (
              <TableRow>
                <TableCell>
                  <strong>Total</strong>
                </TableCell>
                <TableCell align="right" data-testid="total-quantidade">
                  <strong>{dados.totais.quantidade}</strong>
                </TableCell>
                <TableCell align="right" data-testid="total-valor">
                  <strong>{brl(dados.totais.total)}</strong>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </TableContainer>
    </RelatorioLayout>
  );
}
