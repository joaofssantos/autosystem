import { Download } from '@mui/icons-material';
import { Button } from '@mui/material';
import { useEffect } from 'react';

import { useExportar } from '../../../hooks/useRelatorios.js';
import type { ExportTipo } from '../../../services/relatorios.service.js';

function triggerDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  a.rel = 'noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function ExportButton(props: { tipo: ExportTipo; filtros: Record<string, unknown> }) {
  const exportar = useExportar();

  useEffect(() => {
    if (exportar.data?.url) triggerDownload(exportar.data.url);
  }, [exportar.data?.url]);

  return (
    <Button
      startIcon={<Download />}
      variant="outlined"
      onClick={() => exportar.mutate({ tipo: props.tipo, filtros: props.filtros })}
      disabled={exportar.isPending}
    >
      {exportar.isPending ? 'Exportando...' : 'Exportar CSV'}
    </Button>
  );
}

