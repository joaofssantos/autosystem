import { Card, CardActionArea, CardContent, Stack, Typography } from '@mui/material';

export type VeiculoCardData = {
  placa: string;
  marca: string;
  modelo: string;
  ano?: number | null;
};

export function VeiculoCard(props: { veiculo: VeiculoCardData; selected?: boolean; onClick?: () => void }) {
  return (
    <Card
      sx={{
        borderRadius: 3,
        border: (t) => `1px solid ${props.selected ? t.palette.primary.main : t.palette.divider}`,
      }}
    >
      <CardActionArea onClick={props.onClick} disabled={!props.onClick}>
        <CardContent>
          <Typography variant="h6" fontWeight={900}>
            {props.veiculo.placa}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {props.veiculo.marca} {props.veiculo.modelo}
            {props.veiculo.ano ? ` · ${props.veiculo.ano}` : ''}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

