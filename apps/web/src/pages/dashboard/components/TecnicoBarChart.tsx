import { Card, CardContent, Typography } from '@mui/material';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function TecnicoBarChart(props: { data: Array<{ nome: string; receita: number }> }) {
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
          Receita por técnico
        </Typography>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={props.data} layout="vertical" margin={{ left: 24 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" />
            <YAxis type="category" dataKey="nome" width={120} />
            <Tooltip />
            <Bar dataKey="receita" name="Receita" fill="#6a1b9a" />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

