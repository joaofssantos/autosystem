import { Add } from '@mui/icons-material';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { useAdicionarGrupo, useOs } from '../../hooks/useOs.js';
import { useFichaTecnica } from '../../hooks/usePesquisa.js';
import { OsGrupoAccordion } from './components/OsGrupoAccordion.js';
import { OsPdfButton } from './components/OsPdfButton.js';
import { OsStatusActions } from './components/OsStatusActions.js';
import { OsStatusBadge } from './components/OsStatusBadge.js';
import { OsFaturadaChip } from './components/OsFaturadaChip.js';
import { OsCabecalhoChips } from './components/OsCabecalhoChips.js';
import { EditarCabecalhoOsDialog } from './components/EditarCabecalhoOsDialog.js';
import { OsFaturamentoActions } from './components/OsFaturamentoActions.js';
import { OsResumoFinanceiro } from './components/OsResumoFinanceiro.js';
import { AdicionarItemDialog } from './components/AdicionarItemDialog.js';
import { DadosTecnicosCard } from '../pesquisa/components/DadosTecnicosCard.js';
import { OsPagamentosTab } from './components/OsPagamentosTab.js';
import { OsPreventivas } from './components/OsPreventivas.js';
import { useCan } from '../../lib/permissions.js';

export function OsDetalhePage() {
  const params = useParams();
  const osId = params.id as string | undefined;
  const osQuery = useOs(osId);

  const [addItemOpen, setAddItemOpen] = useState(false);
  const [addGrupoOpen, setAddGrupoOpen] = useState(false);
  const [fichaOpen, setFichaOpen] = useState(false);
  const [cabecalhoOpen, setCabecalhoOpen] = useState(false);
  const [grupoNome, setGrupoNome] = useState('');
  const [tab, setTab] = useState<'itens' | 'pagamentos'>('itens');
  const canVerFinanceiro = useCan('financeiro:read');

  const adicionarGrupo = useAdicionarGrupo();

  // BUG: os hooks precisam ser chamados incondicionalmente, na mesma ordem, em todo render
  // (Rules of Hooks). `os` era lido de `osQuery.data.data` DEPOIS de returns antecipados
  // (loading/erro), então `useFichaTecnica` só era chamado quando os dados já tinham
  // carregado — variando a quantidade de hooks entre renders e travando a página (React
  // detecta a violação e aborta o render; sem error boundary, a tela fica presa no
  // spinner de "Carregando..." do estado anterior). Lendo `os` com optional chaining ANTES
  // dos returns antecipados garante que todo hook seja sempre chamado.
  const os = osQuery.data?.data;
  const fichaQuery = useFichaTecnica(fichaOpen ? os?.veiculo?.id ?? undefined : undefined);

  if (!osId) return <Alert severity="error">OS inválida.</Alert>;
  if (osQuery.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (osQuery.isError || !os) return <Alert severity="error">Erro ao carregar OS.</Alert>;

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="h5" fontWeight={900}>
              {os.numero}
            </Typography>
            <OsStatusBadge status={os.status} />
            <OsFaturadaChip faturadaEm={os.faturadaEm} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {os.cliente?.nome ?? '—'} · {os.veiculo ? `${os.veiculo.marca} ${os.veiculo.modelo} · ${os.veiculo.placa}` : '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            KM entrada: {os.kmEntrada} · Previsão: {os.previsaoEntrega ?? '—'}
          </Typography>
          <OsCabecalhoChips os={os} />
        </Box>

        <Stack direction="row" spacing={1} alignItems="center">
          <Button variant="outlined" onClick={() => setCabecalhoOpen(true)} disabled={os.status === 'CANCELADA'} data-testid="os-editar-cabecalho">
            Editar dados
          </Button>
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

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <OsStatusActions osId={os.id} status={os.status} />
        <OsFaturamentoActions osId={os.id} status={os.status} faturadaEm={os.faturadaEm} />
      </Stack>

      {canVerFinanceiro ? (
        <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }} data-testid="os-tabs">
          <Tab value="itens" label="Itens" data-testid="os-tab-itens" />
          <Tab value="pagamentos" label="Pagamentos" data-testid="os-tab-pagamentos" />
        </Tabs>
      ) : null}

      {tab === 'pagamentos' && canVerFinanceiro ? (
        <OsPagamentosTab osId={os.id} />
      ) : (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <OsGrupoAccordion os={os} />
          </Box>
          <Box sx={{ width: { md: 360 }, flexShrink: 0 }}>
            <OsResumoFinanceiro os={os} />
          </Box>
        </Stack>
      )}

      {os.status === 'ENTREGUE' ? <OsPreventivas osId={os.id} /> : null}

      <EditarCabecalhoOsDialog open={cabecalhoOpen} onClose={() => setCabecalhoOpen(false)} os={os} />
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
