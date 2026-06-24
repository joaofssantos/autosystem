import { Alert, Box, Button, Card, CardContent, Divider, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useOs } from '../../hooks/useOs.js';
import { useConcluirDiagnostico, useCriarDiagnostico, useDiagnostico, useDiagnosticos, useReabrirDiagnostico } from '../../hooks/useDiagnostico.js';
import { DiagnosticoChat } from './components/DiagnosticoChat.js';
import { DiagnosticoHeader } from './components/DiagnosticoHeader.js';
import { DtcInput } from './components/DtcInput.js';

function latestOrNull<T>(items: T[]): T | null {
  return items[0] ?? null;
}

export function DiagnosticoPage() {
  const params = useParams();
  const navigate = useNavigate();
  const osId = params.osId as string | undefined;

  const osQuery = useOs(osId);
  const veiculoId = osQuery.data?.data.veiculo?.id ?? null;

  const diagList = useDiagnosticos(osId);

  const currentDiagnosticoId = useMemo(() => {
    const list = diagList.data?.data ?? [];
    const latest = latestOrNull(list);
    return latest?.id ?? null;
  }, [diagList.data?.data]);

  const diag = useDiagnostico(currentDiagnosticoId ?? undefined);

  const criar = useCriarDiagnostico();
  const concluir = useConcluirDiagnostico();
  const reabrir = useReabrirDiagnostico();

  const [dtcs, setDtcs] = useState<string[]>([]);
  const [sintomas, setSintomas] = useState('');

  if (!osId) return <Alert severity="error">OS inválida.</Alert>;
  if (osQuery.isLoading) return <Alert severity="info">Carregando OS...</Alert>;
  if (osQuery.isError || !osQuery.data) return <Alert severity="error">Erro ao carregar OS.</Alert>;

  const os = osQuery.data.data;
  const session = diag.data?.data ?? null;
  const historicoOs = session?.historicoOs ?? [];

  const busy = criar.isPending || concluir.isPending || reabrir.isPending;

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900}>
          Diagnóstico IA
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {os.numero}
        </Typography>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="stretch" sx={{ height: { md: 'calc(100vh - 190px)' } }}>
        <Box sx={{ width: { md: '30%' }, minWidth: 320 }}>
          <Stack spacing={2}>
            <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
                  Veículo
                </Typography>
                <Typography variant="body2" fontWeight={800}>
                  {os.veiculo ? `${os.veiculo.marca} ${os.veiculo.modelo} · ${os.veiculo.placa}` : '—'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  KM: {os.veiculo?.km ?? os.kmEntrada ?? 0}
                </Typography>
                <Divider sx={{ my: 1.5 }} />
                <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
                  Cliente
                </Typography>
                <Typography variant="body2" fontWeight={700}>
                  {os.cliente?.nome ?? '—'}
                </Typography>
              </CardContent>
            </Card>

              <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <DtcInput value={dtcs} onChange={setDtcs} disabled={Boolean(session)} />
                <Divider sx={{ my: 1.5 }} />
                <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
                  Sintomas
                </Typography>
                <TextField
                  multiline
                  minRows={4}
                  value={sintomas}
                  onChange={(e) => setSintomas(e.target.value)}
                  disabled={Boolean(session)}
                  placeholder="Descreva os sintomas em detalhes..."
                  fullWidth
                />
              </CardContent>
            </Card>

            <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
                  Histórico de OS (últimas)
                </Typography>
                {veiculoId ? (
                  historicoOs.length ? (
                    <Stack spacing={1}>
                      {historicoOs.map((o) => (
                        <Box
                          key={o.id}
                          sx={{ p: 1, borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}`, cursor: 'pointer' }}
                          onClick={() => navigate(`/os/${o.id}`)}
                        >
                          <Typography variant="body2" fontWeight={800}>
                            {o.numero} · {o.status}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {new Date(o.createdAt).toLocaleDateString()}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  ) : (
                    <Alert severity="info">Sem histórico disponível.</Alert>
                  )
                ) : (
                  <Alert severity="info">OS sem veículo.</Alert>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          {diagList.isError ? <Alert severity="error">Erro ao carregar sessões.</Alert> : null}

          {session ? (
            <>
              <DiagnosticoHeader
                status={session.status}
                busy={busy}
                onConcluir={() => void concluir.mutateAsync(session.id)}
                onReabrir={() => void reabrir.mutateAsync(session.id)}
              />

              <Card sx={{ borderRadius: 3, height: { md: 'calc(100% - 68px)' } }}>
                <CardContent sx={{ height: '100%' }}>
                  <DiagnosticoChat
                    diagnostico={session}
                    disabled={session.status === 'CONCLUIDO'}
                    onDone={() => void diag.refetch()}
                  />
                </CardContent>
              </Card>
            </>
          ) : (
            <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <Typography variant="h6" fontWeight={900} sx={{ mb: 1 }}>
                  Nova sessão
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Informe sintomas e DTCs e crie uma sessão para iniciar o chat.
                </Typography>
                {criar.isError ? <Alert severity="error">Erro ao criar sessão.</Alert> : null}
                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button
                    variant="contained"
                    disabled={busy || sintomas.trim().length < 5}
                    onClick={async () => {
                      const res = await criar.mutateAsync({ osId, dtcs, sintomas: sintomas.trim() });
                      setDtcs([]);
                      setSintomas('');
                      await diagList.refetch();
                      const id = res.data.diagnosticoId;
                      await navigate(`/os/${osId}/diagnostico#${id}`);
                    }}
                  >
                    Criar sessão
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          )}
        </Box>
      </Stack>
    </Box>
  );
}
