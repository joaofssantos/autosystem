import { Dashboard as DashboardIcon, Engineering, Inventory2, ReceiptLong } from '@mui/icons-material';
import { Alert, Box, Chip, Grid, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { useAlertas, useDashboardGerencial, useDashboardOperacional } from '../../hooks/useDashboard.js';
import { KpiCard } from './components/KpiCard.js';
import { ReceitaLineChart } from './components/ReceitaLineChart.js';
import { TecnicoBarChart } from './components/TecnicoBarChart.js';
import { TopServicosTable } from './components/TopServicosTable.js';
import { AlertaList } from './components/AlertaList.js';
import { GuiaDoMesCard } from './components/GuiaDoMesCard.js';
import { PeriodoSelector, type PeriodoState } from './components/PeriodoSelector.js';

function toMoney(v: number) {
  return `R$ ${v.toFixed(2)}`;
}

export function DashboardPage() {
  const [tab, setTab] = useState(0); // 0 operacional, 1 gerencial
  const [periodo, setPeriodo] = useState<PeriodoState>({ periodo: 'hoje' });

  const operacional = useDashboardOperacional();
  const alertas = useAlertas();
  const gerencial = useDashboardGerencial(periodo);

  const op = operacional.data?.data;
  const ger = gerencial.data?.data;

  const tecnicosChart = useMemo(
    () => (ger?.porTecnico ?? []).map((t) => ({ nome: t.nome, receita: t.receita })),
    [ger?.porTecnico],
  );

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <DashboardIcon color="action" />
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Dashboard
        </Typography>
        <Chip size="small" label={tab === 0 ? 'Operacional' : 'Gerencial'} />
      </Stack>

      <GuiaDoMesCard />

      <Tabs value={tab} onChange={(_, v) => setTab(v)}>
        <Tab label="Operacional" />
        <Tab label="Gerencial" />
      </Tabs>

      {tab === 0 ? (
        <Box sx={{ mt: 2 }}>
          {operacional.isError ? <Alert severity="error">Erro ao carregar dashboard operacional.</Alert> : null}
          <Grid container spacing={2}>
            <Grid item xs={12} md={3}>
              <KpiCard label="OS ativas" value={String(op?.os.totalAtivas ?? '—')} icon={<ReceiptLong color="action" />} />
            </Grid>
            <Grid item xs={12} md={3}>
              <KpiCard label="Em execução" value={String(op?.os.emExecucao ?? '—')} icon={<Engineering color="action" />} />
            </Grid>
            <Grid item xs={12} md={3}>
              <KpiCard label="Estoque crítico" value={String(op?.estoque.itensCriticos ?? '—')} icon={<Inventory2 color="action" />} />
            </Grid>
            <Grid item xs={12} md={3}>
              <KpiCard label="Técnicos em serviço" value={`${op?.tecnicos.emServico ?? '—'} / ${op?.tecnicos.total ?? '—'}`} icon={<Engineering color="action" />} />
            </Grid>

            <Grid item xs={12} md={6}>
              <AlertaList data={alertas.data?.data ?? { estoqueCritico: [], osParada: [], vagaLonga: [] }} />
            </Grid>

            <Grid item xs={12} md={6}>
              <Box sx={{ p: 2, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 3 }}>
                <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
                  Pátio (compacto)
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {(op?.patio.vagas ?? []).slice(0, 18).map((v) => (
                    <Box
                      key={v.id}
                      sx={{
                        px: 1,
                        py: 0.5,
                        borderRadius: 2,
                        border: (t) => `1px solid ${t.palette.divider}`,
                        bgcolor:
                          v.status === 'LIVRE'
                            ? 'success.50'
                            : v.status === 'OCUPADA'
                              ? 'warning.50'
                              : v.status === 'MANUTENCAO'
                                ? 'grey.100'
                                : 'info.50',
                      }}
                    >
                      <Typography variant="caption" fontWeight={800}>
                        {v.codigo} · {v.status}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                  Atualiza a cada 30s
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </Box>
      ) : null}

      {tab === 1 ? (
        <Box sx={{ mt: 2 }}>
          <PeriodoSelector value={periodo} onChange={setPeriodo} />
          {gerencial.isError ? <Alert severity="error" sx={{ mt: 2 }}>Sem acesso ou erro ao carregar gerencial.</Alert> : null}

          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} md={4}>
              <KpiCard
                label="Faturamento"
                value={toMoney(ger?.faturamento.total ?? 0)}
                icon={<DashboardIcon color="action" />}
                variacaoPercent={ger?.faturamento.variacaoPercent}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <KpiCard
                label="Ticket médio"
                value={toMoney(ger?.ticketMedio.valor ?? 0)}
                icon={<ReceiptLong color="action" />}
                variacaoPercent={ger?.ticketMedio.variacaoPercent}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <KpiCard
                label="OS concluídas"
                value={String(ger?.totalOs.concluidas ?? 0)}
                icon={<ReceiptLong color="action" />}
                variacaoPercent={ger?.totalOs.variacaoPercent}
              />
            </Grid>

            <Grid item xs={12}>
              <ReceitaLineChart data={(ger?.receitaPorDia ?? []).map((d) => ({ data: d.data, pecas: d.pecas, maoObra: d.maoObra }))} />
            </Grid>

            <Grid item xs={12} md={6}>
              <TopServicosTable data={ger?.topServicos ?? []} />
            </Grid>
            <Grid item xs={12} md={6}>
              <TecnicoBarChart data={tecnicosChart} />
            </Grid>
          </Grid>
        </Box>
      ) : null}
    </Box>
  );
}

