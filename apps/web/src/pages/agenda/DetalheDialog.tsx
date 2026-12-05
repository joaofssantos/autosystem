import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import type { AgendamentoDto, SituacaoAgendamento } from '@oficina/shared';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { useAbrirOs, useMudarSituacao, useRemoverAgendamento } from '../../hooks/useAgenda.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { resolveRole, useCan } from '../../lib/permissions.js';
import { diaSP, horaSP, rotuloDia } from './datas.js';
import { SituacaoChip } from './ItemAgenda.js';
import { useVeiculosDoCliente, VeiculoSelect } from './VeiculoSelect.js';

function AbrirOsDialog({ a, onClose }: { a: AgendamentoDto; onClose: () => void }) {
  const navigate = useNavigate();
  const abrir = useAbrirOs();
  const veiculos = useVeiculosDoCliente(a.clienteId);
  const [veiculoId, setVeiculoId] = useState(a.veiculoId ?? '');
  // `null` = ainda não digitado: mostra o KM do veículo escolhido.
  const [km, setKm] = useState<string | null>(null);

  const escolhido = (veiculos.data?.data ?? []).find((v) => v.id === veiculoId) as { km?: number } | undefined;
  const kmValor = km ?? String(escolhido?.km ?? (veiculoId === a.veiculoId ? a.veiculo?.km : undefined) ?? '');
  const kmOk = /^\d+$/.test(kmValor);

  const criar = async () => {
    try {
      const os = await abrir.mutateAsync({ id: a.id, data: { veiculoId, kmEntrada: Number(kmValor) } });
      navigate(`/os/${os.id}`);
    } catch {
      // exibido pelo Alert
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Abrir OS — {a.cliente.nome}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {abrir.isError ? <Alert severity="error">{apiErrorMessage(abrir.error)}</Alert> : null}
          {!a.veiculoId ? <Alert severity="info">A OS precisa de um veículo: escolha ou cadastre.</Alert> : null}
          <VeiculoSelect
            clienteId={a.clienteId}
            value={veiculoId}
            onChange={(id) => {
              setVeiculoId(id);
              setKm(null); // o KM digitado era do outro veículo
            }}
          />
          <TextField type="number" label="KM de entrada" value={kmValor} onChange={(e) => setKm(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Voltar</Button>
        <Button variant="contained" onClick={criar} disabled={!veiculoId || !kmOk || abrir.isPending}>
          Criar OS
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function DetalheDialog(props: { a: AgendamentoDto; onEditar: () => void; onClose: () => void }) {
  const { a } = props;
  const podeGravar = useCan('agenda:write');
  const gestor = ['owner', 'manager'].includes(resolveRole());
  const mudar = useMudarSituacao();
  const remover = useRemoverAgendamento();
  const [abrindo, setAbrindo] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const erro = mudar.error ?? remover.error;
  const ocupado = mudar.isPending || remover.isPending;

  const para = (situacao: SituacaoAgendamento) => mudar.mutate({ id: a.id, situacao }, { onSuccess: props.onClose });

  if (abrindo) return <AbrirOsDialog a={a} onClose={() => setAbrindo(false)} />;

  const contato = a.cliente.whatsapp ?? a.cliente.telefone;
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {rotuloDia(diaSP(a.inicio))} às {horaSP(a.inicio)} ({a.duracaoMin} min)
      </DialogTitle>
      <DialogContent>
        <Stack spacing={1} alignItems="flex-start">
          {erro ? <Alert severity="error">{apiErrorMessage(erro)}</Alert> : null}
          <SituacaoChip a={a} />
          <Typography fontWeight={800}>{a.cliente.nome}</Typography>
          {contato ? <Typography variant="body2">{contato}</Typography> : null}
          <Typography variant="body2">
            {a.veiculo ? `${a.veiculo.placa} — ${a.veiculo.marca} ${a.veiculo.modelo}` : 'Sem veículo'}
          </Typography>
          {a.descricao ? <Typography variant="body2">{a.descricao}</Typography> : null}
          {a.ordemServico ? (
            <Button component={Link} to={`/os/${a.ordemServico.id}`}>
              Ver {a.ordemServico.numero}
            </Button>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={props.onClose}>Fechar</Button>
        {podeGravar && (a.situacao !== 'REALIZADO' || gestor) ? (
          <Button color="error" onClick={() => setConfirmando(true)} disabled={ocupado}>
            Excluir
          </Button>
        ) : null}
        {podeGravar && a.situacao === 'ABERTO' ? (
          <>
            <Button onClick={() => para('CANCELADO')} disabled={ocupado}>
              Cancelar agendamento
            </Button>
            <Button onClick={() => para('REALIZADO')} disabled={ocupado}>
              Marcar realizado
            </Button>
            <Button onClick={props.onEditar}>Editar</Button>
            {!a.ordemServicoId ? (
              <Button variant="contained" onClick={() => setAbrindo(true)}>
                Abrir OS
              </Button>
            ) : null}
          </>
        ) : null}
        {podeGravar && (a.situacao === 'CANCELADO' || (a.situacao === 'REALIZADO' && gestor)) ? (
          <Button variant="contained" onClick={() => para('ABERTO')} disabled={ocupado}>
            Reabrir
          </Button>
        ) : null}
      </DialogActions>
      <ConfirmDialog
        open={confirmando}
        title="Excluir agendamento"
        message={`Excluir o agendamento de ${a.cliente.nome}?`}
        loading={remover.isPending}
        onCancel={() => setConfirmando(false)}
        onConfirm={() => remover.mutate(a.id, { onSuccess: props.onClose, onError: () => setConfirmando(false) })}
      />
    </Dialog>
  );
}
