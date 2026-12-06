import { Build } from '@mui/icons-material';
import { Box, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useState } from 'react';

import { ServicoDataGrid } from './components/ServicoDataGrid.js';
import { TemparioResolverWidget } from './components/TemparioResolverWidget.js';
import { ExcluidosButton } from '../../components/ExcluidosButton.js';

function TabPanel(props: { value: number; index: number; children: React.ReactNode }) {
  if (props.value !== props.index) return null;
  return <Box sx={{ mt: 2 }}>{props.children}</Box>;
}

export function ServicosPage() {
  const [tab, setTab] = useState(0);

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <Build color="action" />
        <Typography variant="h5" fontWeight={800}>
          Serviços
        </Typography>
        <Box sx={{ flex: 1 }} />
        <ExcluidosButton recurso="servicos" rotulo="Serviços" rota="/api/v1/servicos" colunas={[{ titulo: 'Nome', valor: (l) => String(l.nome ?? '') }, { titulo: 'Categoria', valor: (l) => String(l.categoria ?? '') }]} />
      </Stack>

      <Tabs value={tab} onChange={(_, v) => setTab(v)}>
        <Tab label="Serviços" />
        <Tab label="Tempário" />
      </Tabs>

      <TabPanel value={tab} index={0}>
        <ServicoDataGrid />
      </TabPanel>

      <TabPanel value={tab} index={1}>
        <TemparioResolverWidget />
      </TabPanel>
    </Box>
  );
}

