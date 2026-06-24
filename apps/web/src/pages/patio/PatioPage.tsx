import { Alert, Box, Tab, Tabs, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { PatioBoard } from './components/PatioBoard.js';
import { VagasGrid } from './components/VagasGrid.js';
import { AlocacoesGrid } from './components/AlocacoesGrid.js';

export function PatioPage() {
  const [tab, setTab] = useState<'painel' | 'vagas' | 'historico'>('painel');

  const header = useMemo(
    () => (
      <Box sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={800}>
          Pátio
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Visão operacional em tempo real e gestão de vagas.
        </Typography>
      </Box>
    ),
    [],
  );

  return (
    <Box>
      {header}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="Painel" value="painel" />
        <Tab label="Gestão de Vagas" value="vagas" />
        <Tab label="Histórico" value="historico" />
      </Tabs>

      {tab === 'painel' ? <PatioBoard /> : null}
      {tab === 'vagas' ? <VagasGrid /> : null}
      {tab === 'historico' ? <AlocacoesGrid /> : null}

      <Alert severity="info" sx={{ mt: 2 }}>
        Dica: o painel faz polling a cada 30s.
      </Alert>
    </Box>
  );
}
