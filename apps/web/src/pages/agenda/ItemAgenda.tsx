import { Chip, ListItemButton, Stack, Typography } from '@mui/material';
import type { AgendamentoDto } from '@oficina/shared';

import { horaSP, rotuloDia, diaSP } from './datas.js';

export function SituacaoChip({ a }: { a: AgendamentoDto }) {
  if (a.atrasado) return <Chip size="small" color="warning" label="Atrasado" />;
  if (a.situacao === 'REALIZADO') return <Chip size="small" color="success" label="Realizado" />;
  if (a.situacao === 'CANCELADO') return <Chip size="small" label="Cancelado" />;
  return <Chip size="small" color="primary" variant="outlined" label="Aberto" />;
}

export function ItemAgenda(props: { a: AgendamentoDto; comData?: boolean; onClick: () => void }) {
  const { a } = props;
  return (
    <ListItemButton
      onClick={props.onClick}
      sx={{ border: 1, borderColor: a.atrasado ? 'warning.main' : 'divider', borderRadius: 2, p: 1, flexGrow: 0 }}
    >
      <Stack spacing={0.5} sx={{ minWidth: 0 }}>
        <Typography variant="body2" fontWeight={800}>
          {props.comData ? `${rotuloDia(diaSP(a.inicio))} ` : ''}
          {horaSP(a.inicio)}
        </Typography>
        <Typography variant="body2" noWrap>
          {a.cliente.nome}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {a.veiculo ? `${a.veiculo.placa} · ${a.veiculo.modelo}` : 'Sem veículo'}
        </Typography>
        <span>
          <SituacaoChip a={a} />
        </span>
      </Stack>
    </ListItemButton>
  );
}
