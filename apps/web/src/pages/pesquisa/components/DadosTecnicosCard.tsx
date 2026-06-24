import { Box, Card, CardContent, Chip, Divider, Grid, Stack, Typography } from '@mui/material';

import type { DadosTecnicos } from '../../../services/pesquisa.service.js';

function Item(props: { label: string; value?: string | number | null }) {
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" color="text.secondary">
        {props.label}
      </Typography>
      <Typography variant="body2" fontWeight={700}>
        {props.value === null || props.value === undefined || props.value === '' ? '—' : String(props.value)}
      </Typography>
    </Stack>
  );
}

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
        {props.title}
      </Typography>
      <Grid container spacing={2}>
        {props.children}
      </Grid>
    </Box>
  );
}

export function DadosTecnicosCard(props: { dados: DadosTecnicos }) {
  const d = props.dados;

  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h6" fontWeight={900}>
            Dados técnicos
          </Typography>
          {d.fonte ? <Chip size="small" label={d.fonte} /> : null}
          {d.consultadoEm ? (
            <Typography variant="caption" color="text.secondary">
              {new Date(d.consultadoEm).toLocaleString()}
            </Typography>
          ) : null}
        </Stack>

        <Section title="Identificação">
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Chassi" value={d.chassi} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Combustível" value={d.combustivel} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Câmbio" value={d.cambio} />
          </Grid>
        </Section>

        <Divider sx={{ my: 2 }} />

        <Section title="Motor">
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Motor" value={d.motor} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Cilindradas" value={d.cilindradas} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Potência" value={d.potencia} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Torque" value={d.torqueMotor} />
          </Grid>
        </Section>

        <Divider sx={{ my: 2 }} />

        <Section title="Fluidos">
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Óleo do motor" value={d.oleoMotor} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Capacidade (L)" value={d.capacidadeOleoL} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Fluido de freio" value={d.fluido_freio} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <Item label="Fluido do câmbio" value={d.fluido_cambio} />
          </Grid>
        </Section>

        <Divider sx={{ my: 2 }} />

        <Section title="Dimensões">
          <Grid item xs={12} sm={6} md={3}>
            <Item label="Comprimento (mm)" value={d.comprimento} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Item label="Largura (mm)" value={d.largura} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Item label="Altura (mm)" value={d.altura} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Item label="Peso (kg)" value={d.pesoKg} />
          </Grid>
        </Section>

        {d.fipe ? (
          <>
            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
              FIPE
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Item label="Código" value={d.fipe.codigo} />
              <Item label="Valor" value={d.fipe.valor} />
              <Item label="Referência" value={d.fipe.referencia} />
            </Stack>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

