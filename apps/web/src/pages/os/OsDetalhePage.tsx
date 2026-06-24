import { Add } from '@mui/icons-material';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { useAdicionarGrupo, useOs } from '../../hooks/useOs.js';
import { useFichaTecnica } from '../../hooks/usePesquisa.js';
import { OsGrupoAccordion } from './components/OsGrupoAccordion.js';
import { OsPdfButton } from './components/OsPdfButton.js';
import { OsStatusActions } from './components/OsStatusActions.js';
import { OsStatusBadge } from './components/OsStatusBadge.js';
import { OsResumoFinanceiro } from './components/OsResumoFinanceiro.js';
import { AdicionarItemDialog } from './components/AdicionarItemDialog.js';
import { DadosTecnicosCard } from '../pesquisa/components/DadosTecnicosCard.js';

export function OsDetalhePage() {
  const params = useParams();
  const osId = params.id as string | undefined;
  const osQuery = useOs(osId);

  const [addItemOpen, setAddItemOpen] = useState(false);
  const [addGrupoOpen, setAddGrupoOpen] = useState(false);
  const [fichaOpen, setFichaOpen] = useState(false);
  const [grupoNome, setGrupoNome] = useState('');

  const adicionarGrupo = useAdicionarGrupo();

  if (!osId) return <Alert severity="error">OS inválida.</Alert>;
  if (osQuery.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (osQuery.isError || !osQuery.data) return <Alert severity="error">Erro ao carregar OS.</Alert>;

  const os = osQuery.data.data;
  const fichaQuery = useFichaTecnica(fichaOpen ? os.veiculo?.id ?? undefined : undefined);

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="h5" fontWeight={900}>
              {os.numero}
            </Typography>
            <OsStatusBadge status={os.status} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {os.cliente?.nome ?? '—'} · {os.veiculo ? `${os.veiculo.marca} ${os.veiculo.modelo} · ${os.veiculo.placa}` : '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            KM entrada: {os.kmEntrada} · Previsão: {os.previsaoEntrega ?? '—'}
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center">
          <OsPdfButton os={os} />
          <Button variant="outlined" onClick={() => setFichaOpen(true)} disabled={!os.veiculo?.id}>
            Ficha Técnica
          </Button>
          <Button variant="outlined" component={Link} to={`/os/${os.id}/contrato`}>
            Contrato
          </Button>
          <Button variant="outlined" component={Link} to={`/os/${os.id}/diagnostico`}>
            Diagnóstico IA
          </Button>
          <Button startIcon={<Add />} variant="contained" onClick={() => setAddItemOpen(true)}>
            Adicionar item
          </Button>
          <Button variant="outlined" onClick={() => setAddGrupoOpen(true)}>
            Novo grupo
          </Button>
        </Stack>
      </Stack>

      <Box sx={{ mb: 2 }}>
        <OsStatusActions osId={os.id} status={os.status} />
      </Box>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <OsGrupoAccordion os={os} />
        </Box>
        <Box sx={{ width: { md: 360 }, flexShrink: 0 }}>
          <OsResumoFinanceiro os={os} />
        </Box>
      </Stack>

      <AdicionarItemDialog open={addItemOpen} onClose={() => setAddItemOpen(false)} os={os} />

      <Dialog open={fichaOpen} onClose={() => setFichaOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Ficha Técnica</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {!os.veiculo?.id ? <Alert severity="info">OS sem veículo.</Alert> : null}
            {fichaQuery.isError ? <Alert severity="error">Erro ao carregar ficha técnica.</Alert> : null}
            {fichaQuery.isLoading ? <Alert severity="info">Carregando...</Alert> : null}
            {fichaQuery.data?.data ? (
              <DadosTecnicosCard dados={fichaQuery.data.data} />
            ) : os.veiculo?.id ? (
              <Alert severity="warning">Veículo sem dados técnicos. Use “Pesquisa → Placa” para consultar.</Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFichaOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={addGrupoOpen} onClose={() => setAddGrupoOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Novo grupo</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {adicionarGrupo.isError ? <Alert severity="error">Erro ao criar grupo.</Alert> : null}
            <TextField label="Nome do grupo" value={grupoNome} onChange={(e) => setGrupoNome(e.target.value)} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddGrupoOpen(false)} disabled={adicionarGrupo.isPending}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={async () => {
              if (!grupoNome.trim()) return;
              await adicionarGrupo.mutateAsync({ osId: os.id, data: { nome: grupoNome.trim() } });
              setGrupoNome('');
              setAddGrupoOpen(false);
            }}
            disabled={adicionarGrupo.isPending}
          >
            Criar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
