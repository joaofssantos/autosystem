import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import { useAprovarDvi, useDviPublic } from '../../hooks/useChecklist.js';

function StatusChip(props: { status?: 'OK' | 'ATENCAO' | 'CRITICO' | null }) {
  if (!props.status) return <Chip size="small" label="—" variant="outlined" />;
  const color = props.status === 'OK' ? 'success' : props.status === 'ATENCAO' ? 'warning' : 'error';
  return <Chip size="small" label={props.status} color={color} variant="outlined" />;
}

export function DviPublicPage() {
  const params = useParams();
  const token = params.token as string | undefined;
  const dvi = useDviPublic(token);
  const aprovar = useAprovarDvi();

  const [selected, setSelected] = useState<string[]>([]);

  const data = dvi.data?.data;
  const os = data?.ordemServico;
  const checklist = os?.checklist ?? null;
  const respostas: any[] = checklist?.respostas ?? [];

  const expiraEm = data?.expiresAt ? new Date(data.expiresAt).toLocaleDateString() : null;

  const itensAprovaveis = useMemo(() => respostas.filter((r) => r.id && (r.status === 'ATENCAO' || r.status === 'CRITICO')), [respostas]);

  if (!token) return <Alert severity="error">Token inválido.</Alert>;
  if (dvi.isLoading) return <Alert severity="info">Carregando DVI...</Alert>;
  if (dvi.isError) return <Alert severity="error">Token expirado ou inválido.</Alert>;
  if (!os || !checklist) return <Alert severity="error">DVI indisponível.</Alert>;

  return (
    <Box sx={{ maxWidth: 980, mx: 'auto', p: 2 }}>
      <Stack spacing={1} sx={{ mb: 2 }}>
        <Typography variant="h4" fontWeight={900}>
          DVI — Inspeção Digital
        </Typography>
        <Typography color="text.secondary">
          Veículo: {os.veiculo?.marca ?? ''} {os.veiculo?.modelo ?? ''} · Placa: {os.veiculo?.placa ?? '—'}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Token válido até {expiraEm ?? '—'}
        </Typography>
      </Stack>

      <Stack spacing={1.5}>
        {respostas.map((r) => {
          const checked = selected.includes(r.id);
          return (
            <Box key={r.id} sx={{ p: 2, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 3 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography fontWeight={900} sx={{ flex: 1 }}>
                  {r.categoria} · {r.itemDescricao}
                </Typography>
                <StatusChip status={r.status} />
                {itensAprovaveis.some((x) => x.id === r.id) ? (
                  <Button
                    size="small"
                    variant={checked ? 'contained' : 'outlined'}
                    onClick={() => setSelected((prev) => (checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]))}
                  >
                    {checked ? 'Selecionado' : 'Aprovar'}
                  </Button>
                ) : null}
              </Stack>
              {r.fotos?.length ? (
                <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap' }} useFlexGap>
                  {r.fotos.map((u: string) => (
                    <Box key={u} component="img" src={u} alt="foto" sx={{ width: 110, height: 90, objectFit: 'cover', borderRadius: 2 }} />
                  ))}
                </Stack>
              ) : null}
            </Box>
          );
        })}
      </Stack>

      <Box sx={{ mt: 3 }}>
        <Button
          variant="contained"
          disabled={!selected.length || aprovar.isPending}
          onClick={async () => {
            await aprovar.mutateAsync({ token, itensAprovados: selected });
            window.alert('Aprovação registrada.');
          }}
        >
          Aprovar orçamento
        </Button>
      </Box>
    </Box>
  );
}

