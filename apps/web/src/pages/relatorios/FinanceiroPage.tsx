import { Paid, ReceiptLong } from '@mui/icons-material';
import { Alert, Grid } from '@mui/material';
import { useMemo, useState } from 'react';

import { KpiCard } from '../dashboard/components/KpiCard.js';
import { ReceitaLineChart } from '../dashboard/components/ReceitaLineChart.js';
import type { PeriodoState } from '../dashboard/components/PeriodoSelector.js';
import { RelatorioLayout } from './components/RelatorioLayout.js';
import { DreTable } from './components/DreTable.js';
import { useDre, useFinanceiro } from '../../hooks/useRelatorios.js';

function defaultPeriodo(): PeriodoState {
  const now = new Date();
  const de = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  return { periodo: 'personalizado', de, ate: now.toISOString() };
}

function toMoney(v: number) {
  return `R$ ${v.toFixed(2)}`;
}

export function FinanceiroPage() {
  const [periodo, setPeriodo] = useState<PeriodoState>(defaultPeriodo());
  const de = periodo.de ?? new Date(Date.now() - 30 * 864e5).toISOString();
  const ate = periodo.ate ?? new Date().toISOString();

  const fin = useFinanceiro({ de, ate });
  const dre = useDre({ de, ate });

  const k = fin.data?.data;
  const dreData = dre.data?.data;

  const chart = useMemo(() => {
    // backend financeiro não traz série diária; usamos placeholder vazio (dados diários estão no dashboard gerencial)
    return [] as Array<{ data: string; pecas: number; maoObra: number }>;
  }, []);

  return (
    <RelatorioLayout title="Financeiro" periodo={periodo} onPeriodoChange={setPeriodo} exportTipo="financeiro" exportFiltros={{ de, ate }}>
      {fin.isError ? <Alert severity="error">Erro ao carregar financeiro.</Alert> : null}
      {dre.isError ? <Alert severity="error">Erro ao carregar DRE.</Alert> : null}

      <Grid container spacing={2}>
        <Grid item xs={12} md={4}>
          <KpiCard label="Faturamento total" value={toMoney(k?.faturamentoTotal ?? 0)} icon={<Paid color="action" />} />
        </Grid>
        <Grid item xs={12} md={4}>
          <KpiCard label="Ticket médio" value={toMoney(k?.ticketMedio ?? 0)} icon={<ReceiptLong color="action" />} />
        </Grid>
        <Grid item xs={12} md={4}>
          <KpiCard label="OS concluídas" value={String(k?.osConcluidas ?? 0)} icon={<ReceiptLong color="action" />} />
        </Grid>

        <Grid item xs={12}>
          <ReceitaLineChart data={chart} />
        </Grid>

        <Grid item xs={12}>
          {dreData ? <DreTable data={dreData} /> : null}
        </Grid>
      </Grid>
    </RelatorioLayout>
  );
}

