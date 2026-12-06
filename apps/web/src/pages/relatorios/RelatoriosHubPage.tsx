import { Assessment, Groups, Inventory2, Paid, QueryStats, TrendingUp } from '@mui/icons-material';
import { Box, Card, CardActionArea, CardContent, Grid, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

import { hasPermission } from '@oficina/shared';
import { env } from '../../lib/env.js';

function resolveRole(): 'owner' | 'manager' | 'receptionist' | 'mechanic' | 'customer' {
  // Heurística mínima: em desenvolvimento com dev-token, backend assume owner.
  if (import.meta.env.DEV && env.API_TOKEN === 'dev-token') return 'owner';
  return 'mechanic';
}

export function RelatoriosHubPage() {
  const role = resolveRole();
  const canFinance = hasPermission(role, 'relatorio:financeiro');

  return (
    <Box>
      <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>
        Relatórios
      </Typography>

      <Grid container spacing={2}>
        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: 3 }}>
            <CardActionArea component={Link} to="/relatorios/produtividade">
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Groups color="action" />
                  <Box>
                    <Typography fontWeight={900}>Produtividade</Typography>
                    <Typography variant="caption" color="text.secondary">
                      OS e receita por técnico
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>

        {canFinance ? (
          <Grid item xs={12} md={4}>
            <Card sx={{ borderRadius: 3 }}>
              <CardActionArea component={Link} to="/relatorios/financeiro">
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Paid color="action" />
                    <Box>
                      <Typography fontWeight={900}>Financeiro</Typography>
                      <Typography variant="caption" color="text.secondary">
                        KPIs + DRE
                      </Typography>
                    </Box>
                  </Stack>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ) : null}

        {canFinance ? (
          <Grid item xs={12} md={4}>
            <Card sx={{ borderRadius: 3 }}>
              <CardActionArea component={Link} to="/relatorios/indicadores" data-testid="hub-indicadores">
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <TrendingUp color="action" />
                    <Box>
                      <Typography fontWeight={900}>Indicadores</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Margem, ponto de equilíbrio e lucro por mês
                      </Typography>
                    </Box>
                  </Stack>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ) : null}

        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: 3 }}>
            <CardActionArea component={Link} to="/relatorios/estoque">
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Inventory2 color="action" />
                  <Box>
                    <Typography fontWeight={900}>Estoque</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Giro e alertas
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: 3 }}>
            <CardActionArea component={Link} to="/relatorios/clientes">
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Assessment color="action" />
                  <Box>
                    <Typography fontWeight={900}>Clientes</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Ranking e inativos
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ borderRadius: 3 }}>
            <CardActionArea component={Link} to="/relatorios/veiculo">
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <QueryStats color="action" />
                  <Box>
                    <Typography fontWeight={900}>Histórico do veículo</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Timeline de OS por veículo
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}

