import { Add, Edit } from '@mui/icons-material';
import { Alert, Box, Button, Card, CardContent, Chip, Divider, Stack, Typography } from '@mui/material';
import { Link, useParams } from 'react-router-dom';

import { VeiculoCard } from '../../components/VeiculoCard.js';
import { formatBRL } from '../../lib/money.js';
import { useCliente, useClienteHistorico } from '../../hooks/useClientes.js';
import { useInteracoes } from '../../hooks/useCrm.js';
import { useCan } from '../../lib/permissions.js';

function HistoricoCobrancas({ clienteId }: { clienteId: string }) {
  const q = useInteracoes({ clienteId, tipo: 'COBRANCA', page: 1, pageSize: 20 });
  const itens = q.data?.data ?? [];
  return (
    <Card sx={{ borderRadius: 3, mt: 2 }} data-testid="cliente-cobrancas">
      <CardContent>
        <Typography variant="subtitle2" fontWeight={900}>
          Cobranças enviadas
        </Typography>
        <Divider sx={{ my: 1.5 }} />
        <Stack spacing={1}>
          {itens.map((i) => (
            <Box key={i.id} sx={{ p: 1, borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}` }} data-testid="cliente-cobranca-item">
              <Typography variant="caption" color="text.secondary">
                {new Date(i.createdAt).toLocaleDateString('pt-BR')} · {i.status}
              </Typography>
              <Typography variant="body2">{i.mensagem}</Typography>
            </Box>
          ))}
          {itens.length === 0 && !q.isLoading ? <Alert severity="info">Nenhuma cobrança enviada.</Alert> : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

export function ClienteDetalhePage() {
  const params = useParams();
  const id = params.id as string | undefined;

  const cliente = useCliente(id);
  const hist = useClienteHistorico(id);
  const podeVerCrm = useCan('crm:read');

  if (!id) return <Alert severity="error">Cliente inválido.</Alert>;
  if (cliente.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (cliente.isError || !cliente.data) return <Alert severity="error">Cliente não encontrado.</Alert>;

  const c = cliente.data.data as any;
  const veiculos = (c.veiculos ?? []) as any[];

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" fontWeight={900}>
            {c.nome}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {c.tipo} {c.documento ? `· ${c.documento}` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<Edit />} component={Link} to={`/clientes/${id}/editar`}>
            Editar
          </Button>
          <Button variant="contained" startIcon={<Add />} component={Link} to={`/os/nova?clienteId=${id}`}>
            Nova OS
          </Button>
        </Stack>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Card sx={{ borderRadius: 3, mb: 2 }}>
            <CardContent>
              <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
                Contato
              </Typography>
              <Typography variant="body2">{c.telefone ?? '—'}</Typography>
              <Typography variant="body2">{c.whatsapp ?? '—'}</Typography>
              <Typography variant="body2">{c.email ?? '—'}</Typography>
              {c.bloqueioInadimplencia ? (
                <Chip
                  size="small"
                  color="warning"
                  sx={{ mt: 1 }}
                  label={`Bloqueio por inadimplência · limite ${formatBRL(c.limiteInadimplencia)}`}
                  data-testid="cliente-bloqueio-chip"
                />
              ) : null}
            </CardContent>
          </Card>

          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={900}>
                  Veículos
                </Typography>
                <Button size="small" startIcon={<Add />} component={Link} to={`/veiculos/novo?clienteId=${id}`}>
                  Adicionar
                </Button>
              </Stack>
              <Stack spacing={1}>
                {veiculos.map((v) => (
                  <VeiculoCard key={v.id} veiculo={{ placa: v.placa, marca: v.marca, modelo: v.modelo, ano: v.ano }} onClick={() => {}} />
                ))}
                {veiculos.length === 0 ? <Alert severity="info">Nenhum veículo vinculado.</Alert> : null}
              </Stack>
            </CardContent>
          </Card>
        </Box>

        <Box sx={{ width: { md: 420 }, flexShrink: 0 }}>
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="subtitle2" fontWeight={900}>
                Últimas OS
              </Typography>
              <Divider sx={{ my: 1.5 }} />
              {hist.isLoading ? <Alert severity="info">Carregando histórico...</Alert> : null}
              {hist.isError ? <Alert severity="error">Erro ao carregar histórico.</Alert> : null}
              <Stack spacing={1}>
                {(hist.data?.data ?? []).map((o: any) => (
                  <Box key={o.id} sx={{ p: 1, borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}` }}>
                    <Typography fontWeight={800}>{o.numero}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {o.status} · {new Date(o.createdAt).toLocaleDateString()}
                    </Typography>
                  </Box>
                ))}
                {(hist.data?.data ?? []).length === 0 && !hist.isLoading ? <Alert severity="info">Sem OS no histórico.</Alert> : null}
              </Stack>
            </CardContent>
          </Card>
          {podeVerCrm ? <HistoricoCobrancas clienteId={id} /> : null}
        </Box>
      </Stack>
    </Box>
  );
}

