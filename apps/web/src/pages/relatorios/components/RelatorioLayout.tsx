import { Box, Stack, Typography } from '@mui/material';

import { PeriodoSelector, type PeriodoState } from '../../dashboard/components/PeriodoSelector.js';
import { ExportButton } from './ExportButton.js';
import type { ExportTipo } from '../../../services/relatorios.service.js';

export function RelatorioLayout(props: {
  title: string;
  periodo: PeriodoState;
  onPeriodoChange: (p: PeriodoState) => void;
  exportTipo: ExportTipo;
  exportFiltros: Record<string, unknown>;
  children: React.ReactNode;
}) {
  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          {props.title}
        </Typography>
        <PeriodoSelector value={props.periodo} onChange={props.onPeriodoChange} />
        <ExportButton tipo={props.exportTipo} filtros={props.exportFiltros} />
      </Stack>
      {props.children}
    </Box>
  );
}

