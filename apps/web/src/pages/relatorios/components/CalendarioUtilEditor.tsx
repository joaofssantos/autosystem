import { Alert, Box, Button, Stack, ToggleButton, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

import { useCalendarioUtil, useSalvarCalendario } from '../../../hooks/useDesempenho.js';
import { apiErrorMessage } from '../../../lib/errors.js';

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Editor do calendário de dias úteis do mês (W2-6): grade com um botão por dia e Salvar. */
export function CalendarioUtilEditor({ mes, onSalvo }: { mes: string; onSalvo?: () => void }) {
  const q = useCalendarioUtil(mes);
  const salvar = useSalvarCalendario(mes);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (q.data) setMarcados(new Set(q.data.dias));
  }, [q.data]);

  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const total = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const primeiro = new Date(Date.UTC(ano, m - 1, 1)).getUTCDay();
  const dia = (d: number) => `${mes}-${String(d).padStart(2, '0')}`;
  const alternar = (d: number) =>
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(dia(d))) novo.delete(dia(d));
      else novo.add(dia(d));
      return novo;
    });
  const editavel = q.data?.editavel ?? false;

  return (
    <Stack spacing={2} data-testid="calendario-editor">
      <Typography fontWeight={900}>
        Dias úteis de {MESES[m - 1]} de {ano}
      </Typography>
      {q.data && !q.data.informado ? (
        <Alert severity="info" data-testid="calendario-sugestao">
          Sugestão inicial: segunda a sexta. Desmarque feriados e marque os sábados em que a oficina abre, e salve.
        </Alert>
      ) : null}
      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar o calendário.')}</Alert> : null}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5, maxWidth: 420 }}>
        {SEMANA.map((s) => (
          <Typography key={s} variant="caption" align="center" color="text.secondary">
            {s}
          </Typography>
        ))}
        {Array.from({ length: primeiro }, (_, i) => (
          <Box key={`v${i}`} />
        ))}
        {Array.from({ length: total }, (_, i) => i + 1).map((d) => (
          <ToggleButton
            key={d}
            value={dia(d)}
            size="small"
            selected={marcados.has(dia(d))}
            disabled={!editavel}
            onChange={() => alternar(d)}
            data-testid={`calendario-dia-${d}`}
            aria-pressed={marcados.has(dia(d))}
            sx={{ minWidth: 0, py: 0.5 }}
          >
            {d}
          </ToggleButton>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary" data-testid="calendario-contagem">
        {marcados.size} dia(s) útil(eis) marcado(s)
      </Typography>
      {!editavel && q.data ? <Alert severity="warning">Só é possível indicar os dias úteis até o próximo mês.</Alert> : null}
      {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error, 'Erro ao salvar o calendário.')}</Alert> : null}
      {salvar.isSuccess ? (
        <Alert severity="success" data-testid="calendario-ok">
          Calendário salvo.
        </Alert>
      ) : null}
      <Stack direction="row">
        <Button
          variant="contained"
          disabled={!editavel || salvar.isPending}
          onClick={() => salvar.mutate([...marcados].sort(), { onSuccess: () => onSalvo?.() })}
          data-testid="calendario-salvar"
        >
          Salvar
        </Button>
      </Stack>
    </Stack>
  );
}
