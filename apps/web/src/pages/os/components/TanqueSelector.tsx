import { ToggleButton, ToggleButtonGroup, Typography, Stack } from '@mui/material';
import { NIVEIS_TANQUE, NIVEL_TANQUE_ROTULO, type NivelTanque } from '@oficina/shared';

const CURTO: Record<NivelTanque, string> = { VAZIO: 'Vazio', QUARTO: '1/4', MEIO: '1/2', TRES_QUARTOS: '3/4', CHEIO: 'Cheio' };

/** Nível de combustível na entrada em 5 passos (0/25/50/75/100%). Clicar no passo marcado limpa (não informado). */
export function TanqueSelector(props: { value: NivelTanque | null | undefined; onChange: (v: NivelTanque | null) => void; disabled?: boolean }) {
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" color="text.secondary">
        Nível do tanque na entrada
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={props.value ?? null}
        disabled={props.disabled}
        onChange={(_, v: NivelTanque | null) => props.onChange(v)}
        aria-label="Nível do tanque"
        data-testid="tanque-selector"
      >
        {NIVEIS_TANQUE.map((n) => (
          <ToggleButton key={n} value={n} aria-label={NIVEL_TANQUE_ROTULO[n]} data-testid={`tanque-${n}`}>
            {CURTO[n]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}
