import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { AGENDA_DURACAO_PADRAO_MIN, instanteSP, type AgendamentoDto } from '@oficina/shared';

import { ClienteSearch, type ClienteOption } from '../../components/ClienteSearch.js';
import { useAgenda, useSalvarAgendamento } from '../../hooks/useAgenda.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { addDias, diaSP, horaSP } from './datas.js';
import { VeiculoSelect } from './VeiculoSelect.js';

const fim = (inicioMs: number, duracaoMin: number) => inicioMs + duracaoMin * 60_000;

export function AgendamentoDialog(props: { editar?: AgendamentoDto; diaInicial: string; onClose: () => void }) {
  const { editar } = props;
  const salvar = useSalvarAgendamento();
  const [cliente, setCliente] = useState<ClienteOption | null>(
    editar ? { id: editar.cliente.id, nome: editar.cliente.nome } : null,
  );
  const [veiculoId, setVeiculoId] = useState(editar?.veiculoId ?? '');
  const [data, setData] = useState(editar ? diaSP(editar.inicio) : props.diaInicial);
  const [hora, setHora] = useState(editar ? horaSP(editar.inicio) : '09:00');
  const [duracao, setDuracao] = useState(String(editar?.duracaoMin ?? AGENDA_DURACAO_PADRAO_MIN));
  const [descricao, setDescricao] = useState(editar?.descricao ?? '');

  const duracaoMin = Number(duracao);
  const quando = data && hora ? instanteSP(data, hora).getTime() : Number.NaN;
  const duracaoOk = Number.isInteger(duracaoMin) && duracaoMin >= 5 && duracaoMin <= 1440;
  const valido = Boolean(cliente) && !Number.isNaN(quando) && duracaoOk;

  // Conflito de horário não bloqueia (a oficina atende vários carros): só avisa. Inclui a véspera,
  // para pegar o que começa antes da meia-noite e ainda está em curso.
  const vizinhos = useAgenda(data ? addDias(data, -1) : '', data ? addDias(data, 1) : '', Boolean(data));
  const conflitos = (vizinhos.data ?? []).filter((a) => {
    if (a.id === editar?.id || a.situacao === 'CANCELADO' || Number.isNaN(quando) || !duracaoOk) return false;
    const ini = new Date(a.inicio).getTime();
    return ini < fim(quando, duracaoMin) && quando < fim(ini, a.duracaoMin);
  });

  const submit = async () => {
    try {
      await salvar.mutateAsync({
        id: editar?.id,
        data: {
          clienteId: cliente!.id,
          veiculoId: veiculoId || null,
          inicio: instanteSP(data, hora).toISOString(),
          duracaoMin,
          descricao: descricao.trim() || null,
        },
      });
      props.onClose();
    } catch {
      // exibido pelo Alert
    }
  };

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>{editar ? 'Editar agendamento' : 'Novo agendamento'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error)}</Alert> : null}
          <ClienteSearch
            value={cliente}
            onChange={(c) => {
              setCliente(c);
              setVeiculoId('');
            }}
          />
          <Typography variant="caption">
            <MuiLink href="/clientes/novo" target="_blank" rel="noopener">
              Cadastrar cliente
            </MuiLink>
          </Typography>
          <VeiculoSelect clienteId={cliente?.id} value={veiculoId} onChange={setVeiculoId} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField type="date" label="Data" value={data} onChange={(e) => setData(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField type="time" label="Hora" value={hora} onChange={(e) => setHora(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField
              type="number"
              label="Duração (min)"
              value={duracao}
              onChange={(e) => setDuracao(e.target.value)}
              error={!duracaoOk}
              helperText={duracaoOk ? undefined : 'De 5 a 1440'}
            />
          </Stack>
          {conflitos.length ? (
            <Alert severity="warning" data-testid="agenda-conflito">
              Já há agendamento neste horário: {conflitos.map((a) => `${horaSP(a.inicio)} ${a.cliente.nome}`).join(', ')}
            </Alert>
          ) : null}
          <TextField label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Fechar</Button>
        <Button variant="contained" onClick={submit} disabled={!valido || salvar.isPending}>
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
