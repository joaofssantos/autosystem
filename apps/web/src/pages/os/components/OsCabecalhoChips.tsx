import { LocalGasStation, PriorityHigh } from '@mui/icons-material';
import { Chip, Stack } from '@mui/material';
import { NIVEL_TANQUE_ROTULO } from '@oficina/shared';

import type { OsRow } from '../../../services/os.service.js';

/** W3-B: chips do detalhe da OS — prioritária, tipo, tanque e controle interno. Só mostra o que existe. */
export function OsCabecalhoChips(props: { os: Pick<OsRow, 'prioridade' | 'tipoOs' | 'nivelTanque' | 'controleInterno'> }) {
  const { os } = props;
  if (!os.prioridade && !os.tipoOs && !os.nivelTanque && !os.controleInterno) return null;
  return (
    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap data-testid="os-cabecalho-chips" sx={{ mt: 0.5 }}>
      {os.prioridade ? <Chip size="small" color="error" icon={<PriorityHigh />} label="Prioritária" data-testid="chip-prioridade" /> : null}
      {os.tipoOs ? (
        <Chip size="small" variant="outlined" label={os.tipoOs.ativo === false ? `${os.tipoOs.nome} (inativo)` : os.tipoOs.nome} data-testid="chip-tipo" />
      ) : null}
      {os.nivelTanque ? (
        <Chip size="small" variant="outlined" icon={<LocalGasStation />} label={NIVEL_TANQUE_ROTULO[os.nivelTanque]} data-testid="chip-tanque" />
      ) : null}
      {os.controleInterno ? <Chip size="small" variant="outlined" label={`Controle: ${os.controleInterno}`} data-testid="chip-controle" /> : null}
    </Stack>
  );
}
