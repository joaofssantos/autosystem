import { Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import type { DreData } from '../../../services/relatorios.service.js';

function money(v: number) {
  return `R$ ${v.toFixed(2)}`;
}

export function DreTable(props: { data: DreData }) {
  const d = props.data;
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Linha</TableCell>
          <TableCell align="right">Valor</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        <TableRow>
          <TableCell>Receita bruta (peças)</TableCell>
          <TableCell align="right">{money(d.brutoPecas)}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Receita bruta (mão de obra)</TableCell>
          <TableCell align="right">{money(d.brutoMaoObra)}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Vendas (balcão)</TableCell>
          <TableCell align="right">{money(d.brutoVendas ?? 0)}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell sx={{ fontWeight: 900 }}>Subtotal bruto</TableCell>
          <TableCell align="right" sx={{ fontWeight: 900 }}>
            {money(d.brutoPecas + d.brutoMaoObra + (d.brutoVendas ?? 0))}
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Descontos concedidos</TableCell>
          <TableCell align="right">-{money(d.descontosConcedidos)}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell sx={{ fontWeight: 900 }}>Receita líquida</TableCell>
          <TableCell align="right" sx={{ fontWeight: 900 }}>
            {money(d.receitaLiquida)}
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>CMV (custo de peças)</TableCell>
          <TableCell align="right">-{money(d.custoMercadorias)}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell sx={{ fontWeight: 900 }}>Lucro bruto</TableCell>
          <TableCell align="right" sx={{ fontWeight: 900 }}>
            {money(d.lucroBruto)}
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Margem</TableCell>
          <TableCell align="right">{d.margemPercent.toFixed(2)}%</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

