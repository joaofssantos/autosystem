import { Link as MuiLink, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';

import { buscarVeiculos } from '../../services/os.service.js';

export function useVeiculosDoCliente(clienteId: string | undefined) {
  return useQuery({
    queryKey: ['agenda', 'veiculos', clienteId],
    queryFn: () => buscarVeiculos({ clienteId: clienteId! }),
    enabled: Boolean(clienteId),
  });
}

/** Veículos do cliente; o cadastro usa o formulário existente, em outra aba para não perder o que foi digitado. */
export function VeiculoSelect(props: { clienteId?: string; value: string; onChange: (id: string) => void }) {
  const veiculos = useVeiculosDoCliente(props.clienteId);
  const opcoes = veiculos.data?.data ?? [];
  return (
    <Stack spacing={0.5}>
      <TextField
        select
        label="Veículo"
        value={opcoes.some((v) => v.id === props.value) ? props.value : ''}
        onChange={(e) => props.onChange(e.target.value)}
        disabled={!props.clienteId}
      >
        <MenuItem value="">Sem veículo</MenuItem>
        {opcoes.map((v) => (
          <MenuItem key={v.id} value={v.id}>
            {v.placa} — {v.marca} {v.modelo}
          </MenuItem>
        ))}
      </TextField>
      <Typography variant="caption">
        <MuiLink href="/veiculos/novo" target="_blank" rel="noopener">
          Cadastrar veículo
        </MuiLink>
        {' · '}
        <MuiLink component="button" type="button" onClick={() => void veiculos.refetch()}>
          Atualizar lista
        </MuiLink>
      </Typography>
    </Stack>
  );
}
