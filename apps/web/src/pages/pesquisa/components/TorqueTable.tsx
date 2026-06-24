import { Alert, Box } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { useMemo } from 'react';

export type TorqueItem = { componente: string; torque: string };
type TorqueRow = TorqueItem & { id: string };

function EmptyOverlay() {
  return (
    <Box sx={{ p: 3 }}>
      <Alert severity="info">Sem dados.</Alert>
    </Box>
  );
}

export function TorqueTable(props: { items: TorqueItem[]; loading?: boolean; error?: boolean }) {
  const cols = useMemo<GridColDef<TorqueRow>[]>(
    () => [
      { field: 'componente', headerName: 'Componente', flex: 1, minWidth: 220 },
      { field: 'torque', headerName: 'Torque (N.m)', width: 180 },
    ],
    [],
  );

  if (props.error) return <Alert severity="error">Erro ao carregar torque.</Alert>;

  return (
    <Box sx={{ height: 520 }}>
      <DataGrid
        rows={props.items.map((r, idx) => ({ id: `${idx}`, ...r }))}
        columns={cols}
        loading={Boolean(props.loading)}
        disableRowSelectionOnClick
        slots={{ noRowsOverlay: EmptyOverlay }}
      />
    </Box>
  );
}
