import { Alert, Box, Divider, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { useFichaTecnica, useFipe, useFipeAnos, useFipeMarcas, useFipeModelos, usePartNumber, usePlanoRevisao, useTorqueApertos } from '../../hooks/usePesquisa.js';
import { PlacaSearch } from './components/PlacaSearch.js';
import { DadosTecnicosCard } from './components/DadosTecnicosCard.js';
import { PlanoRevisaoTimeline } from './components/PlanoRevisaoTimeline.js';
import { TorqueTable } from './components/TorqueTable.js';
import { FipeResultCard } from './components/FipeResultCard.js';
import { PartNumberResults } from './components/PartNumberResults.js';
import type { FipeTipo } from '../../services/pesquisa.service.js';

type TabKey = 'placa' | 'fipe' | 'ficha' | 'revisao' | 'torque' | 'partnumber';

function TabPanel(props: { value: TabKey; tab: TabKey; children: React.ReactNode }) {
  if (props.value !== props.tab) return null;
  return <Box sx={{ pt: 2 }}>{props.children}</Box>;
}

export function PesquisaPage() {
  const [tab, setTab] = useState<TabKey>('placa');

  const [veiculoId, setVeiculoId] = useState('');
  const [partQuery, setPartQuery] = useState('');

  const [tipo, setTipo] = useState<FipeTipo>('carros');
  const [marcaId, setMarcaId] = useState<string>('');
  const [modeloId, setModeloId] = useState<string>('');
  const [anoId, setAnoId] = useState<string>('');

  const marcas = useFipeMarcas(tipo);
  const modelos = useFipeModelos(tipo, marcaId || undefined);
  const anos = useFipeAnos(tipo, marcaId || undefined, modeloId || undefined);

  const fipeParams = useMemo(() => {
    if (!marcaId || !modeloId || !anoId) return undefined;
    return { tipo, marcaId, modeloId, anoId };
  }, [anoId, marcaId, modeloId, tipo]);
  const fipe = useFipe(fipeParams);

  const ficha = useFichaTecnica(veiculoId.trim() || undefined);
  const revisao = usePlanoRevisao(veiculoId.trim() || undefined);
  const torque = useTorqueApertos(veiculoId.trim() || undefined);

  const part = usePartNumber(partQuery, undefined);

  return (
    <Box>
      <Stack spacing={0.5} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900}>
          Pesquisa de Veículo
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Consulta por placa, FIPE e dados técnicos (via backend).
        </Typography>
      </Stack>

      <Tabs value={tab} onChange={(_e, v: TabKey) => setTab(v)} variant="scrollable" scrollButtons="auto">
        <Tab value="placa" label="Placa" />
        <Tab value="fipe" label="FIPE" />
        <Tab value="ficha" label="Ficha Técnica" />
        <Tab value="revisao" label="Revisão" />
        <Tab value="torque" label="Torque" />
        <Tab value="partnumber" label="Part Number" />
      </Tabs>
      <Divider />

      <TabPanel value={tab} tab="placa">
        <PlacaSearch />
      </TabPanel>

      <TabPanel value={tab} tab="fipe">
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
            <TextField
              label="Tipo"
              size="small"
              select
              SelectProps={{ native: true }}
              value={tipo}
              onChange={(e) => {
                const next = e.target.value as FipeTipo;
                setTipo(next);
                setMarcaId('');
                setModeloId('');
                setAnoId('');
              }}
              sx={{ width: { xs: '100%', md: 220 } }}
            >
              <option value="carros">Carros</option>
              <option value="motos">Motos</option>
              <option value="caminhoes">Caminhões</option>
            </TextField>

            <TextField
              label="Marca"
              size="small"
              select
              SelectProps={{ native: true }}
              value={marcaId}
              onChange={(e) => {
                setMarcaId(e.target.value);
                setModeloId('');
                setAnoId('');
              }}
              sx={{ width: { xs: '100%', md: 320 } }}
              disabled={marcas.isLoading || marcas.isError}
            >
              <option value="">Selecione...</option>
              {(marcas.data?.data ?? []).map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.nome}
                </option>
              ))}
            </TextField>

            <TextField
              label="Modelo"
              size="small"
              select
              SelectProps={{ native: true }}
              value={modeloId}
              onChange={(e) => {
                setModeloId(e.target.value);
                setAnoId('');
              }}
              sx={{ width: { xs: '100%', md: 360 } }}
              disabled={!marcaId || modelos.isLoading || modelos.isError}
            >
              <option value="">Selecione...</option>
              {(modelos.data?.data ?? []).map((m) => (
                <option key={String(m.codigo)} value={String(m.codigo)}>
                  {m.nome}
                </option>
              ))}
            </TextField>

            <TextField
              label="Ano"
              size="small"
              select
              SelectProps={{ native: true }}
              value={anoId}
              onChange={(e) => setAnoId(e.target.value)}
              sx={{ width: { xs: '100%', md: 220 } }}
              disabled={!modeloId || anos.isLoading || anos.isError}
            >
              <option value="">Selecione...</option>
              {(anos.data?.data ?? []).map((a) => (
                <option key={a.codigo} value={a.codigo}>
                  {a.nome}
                </option>
              ))}
            </TextField>
          </Stack>

          {fipe.isError ? <Alert severity="error">Erro ao consultar FIPE.</Alert> : null}
          {fipe.isLoading ? <Alert severity="info">Consultando FIPE...</Alert> : null}
          {fipe.data?.data ? <FipeResultCard value={fipe.data.data} /> : <Alert severity="info">Selecione marca, modelo e ano.</Alert>}
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="ficha">
        <Stack spacing={2}>
          <TextField
            label="Veículo ID (UUID)"
            size="small"
            value={veiculoId}
            onChange={(e) => setVeiculoId(e.target.value)}
            sx={{ maxWidth: 520 }}
          />
          {!veiculoId.trim() ? <Alert severity="info">Informe um `veiculoId` para consultar.</Alert> : null}

          {veiculoId.trim() ? (
            <>
              {ficha.isError ? <Alert severity="error">Erro ao carregar ficha técnica.</Alert> : null}
              {ficha.isLoading ? <Alert severity="info">Carregando...</Alert> : null}
              {ficha.data?.data ? (
                <DadosTecnicosCard dados={ficha.data.data} />
              ) : (
                <Alert severity="warning">Veículo sem dados técnicos. Use a aba “Placa” para consultar.</Alert>
              )}
            </>
          ) : null}
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="revisao">
        <Stack spacing={2}>
          <TextField
            label="Veículo ID (UUID)"
            size="small"
            value={veiculoId}
            onChange={(e) => setVeiculoId(e.target.value)}
            sx={{ maxWidth: 520 }}
          />
          {veiculoId.trim() ? (
            revisao.isError ? (
              <Alert severity="error">Erro ao carregar plano de revisão.</Alert>
            ) : (
              <PlanoRevisaoTimeline items={revisao.data?.data ?? []} />
            )
          ) : (
            <Alert severity="info">Informe um `veiculoId` para consultar.</Alert>
          )}
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="torque">
        <Stack spacing={2}>
          <TextField
            label="Veículo ID (UUID)"
            size="small"
            value={veiculoId}
            onChange={(e) => setVeiculoId(e.target.value)}
            sx={{ maxWidth: 520 }}
          />
          {veiculoId.trim() ? (
            <TorqueTable items={torque.data?.data ?? []} loading={torque.isLoading} error={torque.isError} />
          ) : (
            <Alert severity="info">Informe um `veiculoId` para consultar.</Alert>
          )}
        </Stack>
      </TabPanel>

      <TabPanel value={tab} tab="partnumber">
        <Stack spacing={2}>
          <TextField
            label="Busca"
            size="small"
            placeholder="Ex: 90915-YZZE1, filtro, pastilha..."
            value={partQuery}
            onChange={(e) => setPartQuery(e.target.value)}
            sx={{ maxWidth: 520 }}
          />
          <PartNumberResults items={part.data?.data ?? []} loading={part.isLoading} error={part.isError} />
        </Stack>
      </TabPanel>
    </Box>
  );
}

