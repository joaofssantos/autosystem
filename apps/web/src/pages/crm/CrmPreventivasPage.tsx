import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link as MuiLink,
  MenuItem, Stack, Switch, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TextField, Typography,
} from '@mui/material';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { instanteSP, type PreventivaDto, type SituacaoPreventiva } from '@oficina/shared';
import { useAgendarPreventiva, useCancelarPreventiva, useLembrarPreventiva, usePreventivas } from '../../hooks/usePreventivas.js';
import { apiErrorMessage } from '../../lib/errors.js';
import { useCan } from '../../lib/permissions.js';
import { formatDataCalendario } from '../../lib/money.js';
import { addDias, diaSP } from '../agenda/datas.js';

const COR: Record<SituacaoPreventiva, 'default' | 'info' | 'primary' | 'success' | 'error'> = {
  PENDENTE: 'default',
  LEMBRADA: 'info',
  AGENDADA: 'primary',
  REALIZADA: 'success',
  CANCELADA: 'error',
};

export function AgendarPreventivaDialog(props: { preventiva: PreventivaDto | null; onClose: () => void }) {
  const p = props.preventiva;
  const agendar = useAgendarPreventiva();
  const [dia, setDia] = useState('');
  const [hora, setHora] = useState('09:00');
  if (!p) return null;
  const padrao = p.dataPrevista && p.dataPrevista > diaSP() ? p.dataPrevista : addDias(diaSP(), 1);
  const diaEfetivo = dia || padrao;
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="xs">
      <DialogTitle>Agendar preventiva</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2">
            {p.cliente.nome} — {p.veiculo.placa} — {p.descricao}
          </Typography>
          {agendar.isError ? <Alert severity="error">{apiErrorMessage(agendar.error)}</Alert> : null}
          <TextField label="Dia" type="date" value={diaEfetivo} onChange={(e) => setDia(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ 'data-testid': 'preventiva-agendar-dia' }} />
          <TextField label="Hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ 'data-testid': 'preventiva-agendar-hora' }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={agendar.isPending}
          data-testid="preventiva-agendar-confirmar"
          onClick={async () => {
            await agendar.mutateAsync({ id: p.id, inicio: instanteSP(diaEfetivo, hora).toISOString() });
            props.onClose();
          }}
        >
          Agendar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function CrmPreventivasPage() {
  const [situacao, setSituacao] = useState<SituacaoPreventiva | ''>('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [atrasadas, setAtrasadas] = useState(false);
  const [porKm, setPorKm] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [agendando, setAgendando] = useState<PreventivaDto | null>(null);

  const q = usePreventivas({
    situacao: situacao || undefined,
    de: de || undefined,
    ate: ate || undefined,
    atrasadas: atrasadas ? true : undefined,
    porKm: porKm ? true : undefined,
    page: page + 1,
    pageSize,
  });
  const lembrar = useLembrarPreventiva();
  const cancelar = useCancelarPreventiva();
  const podeGravar = useCan('preventiva:write');
  const rows = q.data?.data ?? [];
  const erro = lembrar.error ?? cancelar.error;

  return (
    <Box data-testid="preventivas-page">
      <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>
        Próximas preventivas
      </Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <TextField select size="small" label="Situação" value={situacao} onChange={(e) => { setSituacao(e.target.value as SituacaoPreventiva | ''); setPage(0); }} sx={{ minWidth: 180 }} inputProps={{ 'data-testid': 'preventivas-filtro-situacao' }}>
          <MenuItem value="">Todas</MenuItem>
          {(['PENDENTE', 'LEMBRADA', 'AGENDADA', 'REALIZADA', 'CANCELADA'] as const).map((s) => (
            <MenuItem key={s} value={s}>{s}</MenuItem>
          ))}
        </TextField>
        <TextField size="small" label="De" type="date" value={de} onChange={(e) => { setDe(e.target.value); setPage(0); }} InputLabelProps={{ shrink: true }} />
        <TextField size="small" label="Até" type="date" value={ate} onChange={(e) => { setAte(e.target.value); setPage(0); }} InputLabelProps={{ shrink: true }} />
        <FormControlLabel control={<Switch checked={atrasadas} onChange={(e) => { setAtrasadas(e.target.checked); setPage(0); }} inputProps={{ 'data-testid': 'preventivas-filtro-atrasadas' } as React.InputHTMLAttributes<HTMLInputElement>} />} label="Só atrasadas" />
        <FormControlLabel control={<Switch checked={porKm} onChange={(e) => { setPorKm(e.target.checked); setPage(0); }} inputProps={{ 'data-testid': 'preventivas-filtro-por-km' } as React.InputHTMLAttributes<HTMLInputElement>} />} label="Só por km" />
      </Stack>

      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar preventivas.')}</Alert> : null}
      {erro ? <Alert severity="error" sx={{ mb: 1 }}>{apiErrorMessage(erro)}</Alert> : null}

      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" data-testid="preventivas-table">
          <TableHead>
            <TableRow>
              <TableCell>Cliente</TableCell>
              <TableCell>Veículo</TableCell>
              <TableCell>Serviço</TableCell>
              <TableCell>Data prevista</TableCell>
              <TableCell align="right">Km previsto</TableCell>
              <TableCell>Situação</TableCell>
              <TableCell>Lembrete enviado</TableCell>
              <TableCell align="right">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((p) => {
              const aberta = p.situacao === 'PENDENTE' || p.situacao === 'LEMBRADA';
              return (
                <TableRow key={p.id} data-testid="preventiva-row">
                  <TableCell>
                    <MuiLink component={Link} to={`/clientes/${p.cliente.id}`} underline="hover" fontWeight={700}>{p.cliente.nome}</MuiLink>
                    {p.semWhatsapp && aberta ? <Chip size="small" color="warning" label="sem WhatsApp" sx={{ ml: 1 }} /> : null}
                  </TableCell>
                  <TableCell>{p.veiculo.marca} {p.veiculo.modelo} · {p.veiculo.placa}</TableCell>
                  <TableCell>{p.descricao}</TableCell>
                  <TableCell sx={p.atrasada ? { color: 'error.main', fontWeight: 700 } : undefined}>{formatDataCalendario(p.dataPrevista)}</TableCell>
                  <TableCell align="right">{p.kmPrevisto != null ? `${p.kmPrevisto.toLocaleString('pt-BR')} km` : '—'}</TableCell>
                  <TableCell>
                    <Chip size="small" color={COR[p.situacao]} label={p.situacao} />
                    {p.atrasada ? <Chip size="small" color="error" variant="outlined" label="Atrasada" sx={{ ml: 1 }} /> : null}
                  </TableCell>
                  <TableCell>{p.lembreteEnviadoEm ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(p.lembreteEnviadoEm)) : '—'}</TableCell>
                  <TableCell align="right">
                    {podeGravar && aberta ? (
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button size="small" variant="outlined" disabled={p.semWhatsapp || lembrar.isPending} onClick={() => lembrar.mutate(p.id)} data-testid="preventiva-lembrar">Enviar lembrete agora</Button>
                        <Button size="small" variant="contained" onClick={() => setAgendando(p)} data-testid="preventiva-agendar">Agendar</Button>
                        <Button size="small" color="error" variant="outlined" disabled={cancelar.isPending} onClick={() => { if (window.confirm('Cancelar esta preventiva?')) cancelar.mutate(p.id); }} data-testid="preventiva-cancelar">Cancelar</Button>
                      </Stack>
                    ) : podeGravar && p.situacao === 'AGENDADA' ? (
                      <Button size="small" color="error" variant="outlined" disabled={cancelar.isPending} onClick={() => { if (window.confirm('Cancelar esta preventiva e o agendamento?')) cancelar.mutate(p.id); }} data-testid="preventiva-cancelar">Cancelar</Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
            {rows.length === 0 && !q.isLoading ? (
              <TableRow>
                <TableCell colSpan={8}><Alert severity="info">Nenhuma preventiva encontrada.</Alert></TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Box>
      <TablePagination
        component="div"
        data-testid="preventivas-paginacao"
        count={q.data?.meta.total ?? 0}
        page={page}
        rowsPerPage={pageSize}
        rowsPerPageOptions={[20, 50, 100, 200]}
        onPageChange={(_e, p) => setPage(p)}
        onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }}
        labelRowsPerPage="Por página"
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
      />
      <AgendarPreventivaDialog preventiva={agendando} onClose={() => setAgendando(null)} />
    </Box>
  );
}
