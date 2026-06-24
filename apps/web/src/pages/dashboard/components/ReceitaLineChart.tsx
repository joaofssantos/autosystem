import { Card, CardContent, Typography } from '@mui/material';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function ReceitaLineChart(props: { data: Array<{ data: string; pecas: number; maoObra: number }> }) {
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
          Receita por dia
        </Typography>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={props.data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="data" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="pecas" name="Peças" stroke="#1976d2" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="maoObra" name="Mão de obra" stroke="#2e7d32" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

