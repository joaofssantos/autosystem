import { Assessment, Category, Groups, Speed, Receipt, Inventory2, Paid, QueryStats, TrendingUp } from '@mui/icons-material';
import { Box, Card, CardActionArea, CardContent, Grid, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

import { useCan } from '../../lib/permissions.js';

export function RelatoriosHubPage() {
  const canFinance = useCan('relatorio:financeiro');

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
                        KPIs do período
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
              <CardActionArea component={Link} to="/relatorios/faturamento-por-tipo" data-testid="hub-faturamento-tipo">
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Category color="action" />
                    <Box>
                      <Typography fontWeight={900}>Faturamento por tipo de OS</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Quantidade e total por tipo no período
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
              <CardActionArea component={Link} to="/relatorios/dre" data-testid="hub-dre">
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Receipt color="action" />
                    <Box>
                      <Typography fontWeight={900}>DRE</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Resultado do mês por categoria (competência ou caixa)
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

        {canFinance ? (
          <Grid item xs={12} md={4}>
            <Card sx={{ borderRadius: 3 }}>
              <CardActionArea component={Link} to="/relatorios/desempenho" data-testid="hub-desempenho">
                <CardContent>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Speed color="action" />
                    <Box>
                      <Typography fontWeight={900}>Desempenho</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Ritmo do mês em relação à meta, por dia útil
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

