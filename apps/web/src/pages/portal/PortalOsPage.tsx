import { Alert, Box, Button, Card, CardContent, Checkbox, Divider, FormControlLabel, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { aprovarOrcamentoPortal, buscarOsPortal, clearPortalToken, type PortalOsDetalhe } from '../../services/portal.service.js';
import { NIVEL_TANQUE_ROTULO } from '@oficina/shared';

import { AprovarOrcamentoButton } from './components/AprovarOrcamentoButton.js';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function PortalOsPage() {
  const params = useParams();
  const nav = useNavigate();
  const id = params.id as string | undefined;

  const [data, setData] = useState<PortalOsDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Só o que o cliente mexeu; o resto segue o que veio da oficina.
  const [escolhas, setEscolhas] = useState<Record<string, boolean>>({});
  const [erroAprovacao, setErroAprovacao] = useState<string | null>(null);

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

  const itens = data.itens ?? [];
  const marcado = (it: (typeof itens)[number]) => (canApprove ? (escolhas[it.id] ?? it.aprovado) : it.aprovado);
  const marcados = itens.filter(marcado);
  // Mesma fórmula da API: soma dos itens aprovados menos o desconto geral da OS.
  const total = marcados.reduce((s, i) => s + Number(i.total), 0) * (1 - Number(data.desconto ?? 0));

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
          {data.tipoOs ? (
            <Typography variant="body2" color="text.secondary" data-testid="portal-tipo">
              Tipo: {data.tipoOs.nome}
            </Typography>
          ) : null}
          {data.nivelTanque ? (
            <Typography variant="body2" color="text.secondary" data-testid="portal-tanque">
              {NIVEL_TANQUE_ROTULO[data.nivelTanque]}
            </Typography>
          ) : null}
          <Divider sx={{ my: 1.5 }} />
          <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
            Serviços / Itens
          </Typography>
          <Stack spacing={0.75}>
            {itens.map((it) => {
              const ok = marcado(it);
              const linha = (
                <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center" sx={{ width: '100%' }}>
                  <Typography
                    variant="body2"
                    sx={{ fontStyle: it.fornecidoPeloCliente ? 'italic' : 'normal', textDecoration: ok ? 'none' : 'line-through' }}
                  >
                    {it.descricao}
                  </Typography>
                  <Typography variant="body2" sx={{ whiteSpace: 'nowrap', textDecoration: ok ? 'none' : 'line-through' }}>
                    {brl(Number(it.total))}
                  </Typography>
                </Stack>
              );
              return (
                <Box key={it.id} data-testid={`portal-item-${it.id}`}>
                  {canApprove ? (
                    <FormControlLabel
                      sx={{ width: '100%', mr: 0 }}
                      slotProps={{ typography: { sx: { width: '100%' } } }}
                      control={<Checkbox checked={ok} onChange={(e) => setEscolhas({ ...escolhas, [it.id]: e.target.checked })} />}
                      label={linha}
                    />
                  ) : (
                    linha
                  )}
                  {!canApprove && !ok ? (
                    <Typography variant="caption" color="warning.main">
                      Não aprovado
                    </Typography>
                  ) : null}
                </Box>
              );
            })}
            {(data.itens ?? []).length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Nenhum item disponível.
              </Typography>
            ) : null}
          </Stack>

          {itens.length ? (
            <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.5 }}>
              <Typography fontWeight={900}>Total</Typography>
              <Typography fontWeight={900} data-testid="portal-total">
                {brl(total)}
              </Typography>
            </Stack>
          ) : null}

          <Divider sx={{ my: 2 }} />

          {erroAprovacao ? (
            <Alert severity="error" sx={{ mb: 1 }}>
              {erroAprovacao}
            </Alert>
          ) : null}

          {/* Restrição: não exibir dados financeiros internos */}
          {canApprove ? (
            <AprovarOrcamentoButton
              disabled={itens.length > 0 && marcados.length === 0}
              onConfirm={async () => {
                setErroAprovacao(null);
                try {
                  await aprovarOrcamentoPortal(
                    id,
                    marcados.map((i) => i.id),
                    itens.map((i) => i.id),
                    data.updatedAt,
                  );
                } catch (e) {
                  const erro = e as { status?: number; serverMessage?: string };
                  setErroAprovacao(erro.serverMessage ?? 'Não foi possível aprovar.');
                  // Orçamento mudou: mostra a lista atual para o cliente decidir de novo (mantém o que já marcou).
                  if (erro.status === 409) setData((await buscarOsPortal(id)).data);
                  return;
                }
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
