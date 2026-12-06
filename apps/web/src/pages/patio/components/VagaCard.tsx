import { DirectionsCar, Handyman } from '@mui/icons-material';
import { Box, Button, Card, CardContent, Chip, Divider, Stack, Typography } from '@mui/material';
import type { VagaStatus } from '@oficina/shared';
import { useMemo, useState } from 'react';

import { AlocarVagaDialog } from './dialogs/AlocarVagaDialog.js';
import { EncerrarAlocacaoDialog } from './dialogs/EncerrarAlocacaoDialog.js';

const statusStyles: Record<VagaStatus['status'], { label: string; chipColor: 'default' | 'success' | 'warning' | 'info' }> =
  {
    LIVRE: { label: 'Livre', chipColor: 'success' },
    OCUPADA: { label: 'Ocupada', chipColor: 'warning' },
    RESERVADA: { label: 'Reservada', chipColor: 'info' },
    MANUTENCAO: { label: 'Manutenção', chipColor: 'default' },
  };

function backgroundByStatus(status: VagaStatus['status']) {
  if (status === 'LIVRE') return '#E8F5E9';
  if (status === 'OCUPADA') return '#FFF3E0';
  if (status === 'RESERVADA') return '#E3F2FD';
  return '#F5F5F5';
}

export function VagaCard(props: { vaga: VagaStatus }) {
  const { vaga } = props;
  const [alocarOpen, setAlocarOpen] = useState(false);
  const [encerrarOpen, setEncerrarOpen] = useState(false);

  const style = useMemo(() => statusStyles[vaga.status], [vaga.status]);

  const alocacao = vaga.alocacaoAtiva;
  const canAlocar = vaga.status === 'LIVRE';
  const canEncerrar = vaga.status === 'OCUPADA' && !!alocacao;

  return (
    <>
      <Card sx={{ bgcolor: backgroundByStatus(vaga.status), ...(alocacao?.prioridade ? { border: 2, borderColor: 'error.main' } : {}) }}>
        <CardContent>
          <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
            <Box>
              <Typography variant="subtitle2" color="text.secondary">
                {vaga.codigo} • {vaga.tipo}
              </Typography>
              <Typography variant="h6" fontWeight={800}>
                {vaga.nome}
              </Typography>
            </Box>
            <Chip size="small" label={style.label} color={style.chipColor} />
          </Stack>

          <Divider sx={{ my: 1.5 }} />

          {alocacao ? (
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} alignItems="center">
                <DirectionsCar fontSize="small" />
                <Typography fontWeight={800}>{alocacao.veiculo.placa}</Typography>
                <Typography color="text.secondary">
                  {alocacao.veiculo.marca} {alocacao.veiculo.modelo}
                </Typography>
              </Stack>
              <Typography color="text.secondary">Cliente: {alocacao.cliente.nome}</Typography>
              {alocacao.prioridade ? (
                <Chip size="small" color="error" label="Prioritária" sx={{ alignSelf: 'flex-start' }} data-testid="vaga-prioridade" />
              ) : null}
              <Typography color="text.secondary">
                Funcionário: {alocacao.funcionario?.nome ?? '—'}
              </Typography>
              <Typography color="text.secondary">Tempo na vaga: {Math.floor(alocacao.tempoMinutos)} min</Typography>
            </Stack>
          ) : (
            <Stack direction="row" spacing={1} alignItems="center">
              {vaga.status === 'MANUTENCAO' ? <Handyman fontSize="small" /> : <DirectionsCar fontSize="small" />}
              <Typography color="text.secondary">Sem alocação ativa</Typography>
            </Stack>
          )}

          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            <Button variant="contained" size="small" disabled={!canAlocar} onClick={() => setAlocarOpen(true)}>
              Alocar
            </Button>
            <Button variant="outlined" size="small" disabled={!canEncerrar} onClick={() => setEncerrarOpen(true)}>
              Encerrar
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <AlocarVagaDialog open={alocarOpen} onClose={() => setAlocarOpen(false)} vagaId={vaga.id} />
      <EncerrarAlocacaoDialog
        open={encerrarOpen}
        onClose={() => setEncerrarOpen(false)}
        alocacaoId={alocacao?.id ?? null}
      />
    </>
  );
}

