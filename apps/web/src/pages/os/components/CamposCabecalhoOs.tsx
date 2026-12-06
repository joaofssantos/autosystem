import { Autocomplete, FormControlLabel, Stack, Switch, TextField } from '@mui/material';
import { CONTROLE_INTERNO_MAX, type NivelTanque } from '@oficina/shared';

import { useTiposOsOpcoes } from '../../../hooks/useTiposOs.js';
import { TanqueSelector } from './TanqueSelector.js';

export type CamposCabecalho = {
  tipoOsId: string | null;
  prioridade: boolean;
  nivelTanque: NivelTanque | null;
  controleInterno: string;
};

type Opcao = { id: string; nome: string; inativo?: boolean };

/**
 * W3-B: tipo (só ativos, com busca), prioridade, tanque em 5 passos e controle interno.
 * `tipoAtual` é o tipo já gravado na OS: se ficou inativo, continua aparecendo como "(inativo)" para poder ser mantido.
 */
export function CamposCabecalhoOs(props: {
  value: CamposCabecalho;
  onChange: (v: CamposCabecalho) => void;
  tipoAtual?: { id: string; nome: string } | null;
  disabled?: boolean;
}) {
  const { value, onChange } = props;
  const opcoesQuery = useTiposOsOpcoes();
  const ativas: Opcao[] = opcoesQuery.data?.data ?? [];
  const opcoes: Opcao[] =
    props.tipoAtual && !ativas.some((o) => o.id === props.tipoAtual!.id) ? [{ ...props.tipoAtual, inativo: true }, ...ativas] : ativas;
  const set = (parcial: Partial<CamposCabecalho>) => onChange({ ...value, ...parcial });

  return (
    <Stack spacing={2} data-testid="campos-cabecalho-os">
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
        <Autocomplete
          sx={{ minWidth: 260, flex: 1 }}
          options={opcoes}
          disabled={props.disabled}
          getOptionLabel={(o) => (o.inativo ? `${o.nome} (inativo)` : o.nome)}
          value={opcoes.find((o) => o.id === value.tipoOsId) ?? null}
          onChange={(_, o) => set({ tipoOsId: o?.id ?? null })}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          noOptionsText="Nenhum tipo cadastrado (Configurações → Tipos de OS)"
          renderInput={(params) => <TextField {...params} label="Tipo de OS" inputProps={{ ...params.inputProps, 'data-testid': 'os-tipo-input' }} />}
        />
        <FormControlLabel
          control={
            <Switch
              checked={value.prioridade}
              disabled={props.disabled}
              onChange={(e) => set({ prioridade: e.target.checked })}
              inputProps={{ 'aria-label': 'Prioridade', ...({ 'data-testid': 'os-prioridade' } as object) }}
            />
          }
          label="Prioridade"
        />
      </Stack>
      <TanqueSelector value={value.nivelTanque} onChange={(v) => set({ nivelTanque: v })} disabled={props.disabled} />
      <TextField
        label="Controle interno"
        value={value.controleInterno}
        disabled={props.disabled}
        onChange={(e) => set({ controleInterno: e.target.value })}
        inputProps={{ maxLength: CONTROLE_INTERNO_MAX, 'data-testid': 'os-controle-interno' }}
        helperText="Número interno ou etiqueta da oficina (não aparece para o cliente)"
        sx={{ maxWidth: 360 }}
      />
    </Stack>
  );
}

export const cabecalhoVazio: CamposCabecalho = { tipoOsId: null, prioridade: false, nivelTanque: null, controleInterno: '' };
