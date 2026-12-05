import { ChevronLeft, ChevronRight } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import type { AgendamentoDto } from '@oficina/shared';

import { ErrorState } from '../../components/ErrorState.js';
import { useAgenda, useAtrasados } from '../../hooks/useAgenda.js';
import { useCan } from '../../lib/permissions.js';
import { AgendamentoDialog } from './AgendamentoDialog.js';
import { addDias, diaSP, inicioDaSemana, rotuloDia } from './datas.js';
import { DetalheDialog } from './DetalheDialog.js';
import { ItemAgenda } from './ItemAgenda.js';

type Visao = 'semana' | 'dia';
type Aberto = { tipo: 'novo' } | { tipo: 'detalhe' | 'editar'; a: AgendamentoDto } | null;

export function AgendaPage() {
  const podeGravar = useCan('agenda:write');
  const [visao, setVisao] = useState<Visao>('semana');
  const [ref, setRef] = useState(() => diaSP());
  const [aberto, setAberto] = useState<Aberto>(null);

  const de = visao === 'semana' ? inicioDaSemana(ref) : ref;
  const dias = Array.from({ length: visao === 'semana' ? 7 : 1 }, (_, i) => addDias(de, i));
  const agenda = useAgenda(de, dias[dias.length - 1]!);
  const atrasados = useAtrasados();
  const passo = visao === 'semana' ? 7 : 1;

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Typography variant="h5" component="h1" fontWeight={900} sx={{ flex: 1 }}>
          Agenda
        </Typography>
        <ToggleButtonGroup size="small" exclusive value={visao} onChange={(_, v: Visao | null) => v && setVisao(v)}>
          <ToggleButton value="semana">Semana</ToggleButton>
          <ToggleButton value="dia">Dia</ToggleButton>
        </ToggleButtonGroup>
        <IconButton aria-label="Anterior" onClick={() => setRef(addDias(ref, -passo))}>
          <ChevronLeft />
        </IconButton>
        <Button variant="outlined" size="small" onClick={() => setRef(diaSP())}>
          Hoje
        </Button>
        <IconButton aria-label="Próximo" onClick={() => setRef(addDias(ref, passo))}>
          <ChevronRight />
        </IconButton>
        <TextField
          type="date"
          size="small"
          label="Ir para"
          value={ref}
          onChange={(e) => e.target.value && setRef(e.target.value)}
          InputLabelProps={{ shrink: true }}
        />
        {podeGravar ? (
          <Button variant="contained" onClick={() => setAberto({ tipo: 'novo' })}>
            Novo agendamento
          </Button>
        ) : null}
      </Stack>

      {agenda.isLoading ? <LinearProgress /> : null}
      {agenda.isError ? <ErrorState message="Não foi possível carregar a agenda." onRetry={() => void agenda.refetch()} /> : null}

      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} alignItems="flex-start">
        <Box
          sx={{
            flex: 1,
            width: '100%',
            display: 'grid',
            gap: 1,
            gridTemplateColumns:
              visao === 'dia' ? '1fr' : { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(7, minmax(0, 1fr))' },
          }}
        >
          {dias.map((dia) => {
            const doDia = (agenda.data ?? []).filter((a) => diaSP(a.inicio) === dia);
            return (
              <Paper
                key={dia}
                variant="outlined"
                data-testid={`agenda-dia-${dia}`}
                sx={{ p: 1, borderColor: dia === diaSP() ? 'primary.main' : 'divider', minWidth: 0 }}
              >
                <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
                  {rotuloDia(dia)}
                </Typography>
                <Stack spacing={1}>
                  {doDia.map((a) => (
                    <ItemAgenda key={a.id} a={a} onClick={() => setAberto({ tipo: 'detalhe', a })} />
                  ))}
                  {!doDia.length ? (
                    <Typography variant="caption" color="text.secondary">
                      Livre
                    </Typography>
                  ) : null}
                </Stack>
              </Paper>
            );
          })}
        </Box>

        <Paper variant="outlined" data-testid="agenda-atrasados" sx={{ p: 1, width: { xs: '100%', lg: 240 } }}>
          <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
            Atrasados ({atrasados.data?.meta.total ?? 0})
          </Typography>
          {atrasados.isError ? <Alert severity="warning">Não foi possível carregar.</Alert> : null}
          <Stack spacing={1}>
            {atrasados.data && atrasados.data.meta.total > atrasados.data.data.length ? (
              <Typography variant="caption" color="text.secondary">
                Mostrando os 100 mais antigos.
              </Typography>
            ) : null}
            {(atrasados.data?.data ?? []).map((a) => (
              <ItemAgenda key={a.id} a={a} comData onClick={() => setAberto({ tipo: 'detalhe', a })} />
            ))}
          </Stack>
        </Paper>
      </Stack>

      {aberto?.tipo === 'novo' ? <AgendamentoDialog diaInicial={ref} onClose={() => setAberto(null)} /> : null}
      {aberto?.tipo === 'editar' ? (
        <AgendamentoDialog editar={aberto.a} diaInicial={ref} onClose={() => setAberto(null)} />
      ) : null}
      {aberto?.tipo === 'detalhe' ? (
        <DetalheDialog
          a={aberto.a}
          onEditar={() => setAberto({ tipo: 'editar', a: aberto.a })}
          onClose={() => setAberto(null)}
        />
      ) : null}
    </Box>
  );
}
