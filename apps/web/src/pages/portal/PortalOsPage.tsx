import { Alert, Box, Button, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { aprovarOrcamentoPortal, buscarOsPortal, clearPortalToken, type PortalOsDetalhe } from '../../services/portal.service.js';
import { AprovarOrcamentoButton } from './components/AprovarOrcamentoButton.js';

export function PortalOsPage() {
  const params = useParams();
  const nav = useNavigate();
  const id = params.id as string | undefined;

  const [data, setData] = useState<PortalOsDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await buscarOsPortal(id);
        if (!mounted) return;
        setData(res.data);
      } catch {
        if (!mounted) return;
        setError('Não foi possível carregar a OS.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [id]);

  const canApprove = useMemo(() => data?.status === 'AGUARDANDO_APROVACAO', [data?.status]);

  if (!id) return <Alert severity="error">OS inválida.</Alert>;
  if (loading) return <Alert severity="info">Carregando...</Alert>;
  if (error || !data) return <Alert severity="error">{error ?? 'Erro.'}</Alert>;

  return (
    <Box sx={{ p: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Button variant="text" onClick={() => nav('/portal/os')}>
          Voltar
        </Button>
        <Button
          variant="text"
          onClick={() => {
            clearPortalToken();
            nav('/portal');
          }}
        >
          Sair
        </Button>
      </Stack>

      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography variant="h5" fontWeight={900}>
            {data.numero}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Status: {data.status}
          </Typography>
          <Divider sx={{ my: 1.5 }} />
          <Typography variant="subtitle2" fontWeight={900}>
            Veículo
          </Typography>
          <Typography variant="body2">
            {data.veiculo ? `${data.veiculo.marca} ${data.veiculo.modelo} · ${data.veiculo.placa}` : '—'}
          </Typography>
          <Divider sx={{ my: 1.5 }} />
          <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
            Serviços / Itens
          </Typography>
          <Stack spacing={0.75}>
            {(data.itens ?? []).map((it, idx) => (
              <Typography key={`${idx}-${it.descricao}`} variant="body2" sx={{ fontStyle: it.fornecidoPeloCliente ? 'italic' : 'normal' }}>
                • {it.descricao}
              </Typography>
            ))}
            {(data.itens ?? []).length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Nenhum item disponível.
              </Typography>
            ) : null}
          </Stack>

          <Divider sx={{ my: 2 }} />

          {/* Restrição: não exibir dados financeiros internos */}
          {canApprove ? (
            <AprovarOrcamentoButton
              onConfirm={async () => {
                await aprovarOrcamentoPortal(id);
                const refreshed = await buscarOsPortal(id);
                setData(refreshed.data);
              }}
            />
          ) : (
            <Alert severity="info">Aprovação não disponível para o status atual.</Alert>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
