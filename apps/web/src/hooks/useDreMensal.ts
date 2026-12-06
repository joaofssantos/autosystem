import { useQuery } from '@tanstack/react-query';
import type { DreDTO, RegimeDre } from '@oficina/shared';

import { api } from '../lib/api.js';

/** DRE por categoria (W2-7): mês AAAA-MM e regime competência/caixa. */
export function useDreMensal(mes: string, regime: RegimeDre) {
  return useQuery({
    queryKey: ['relatorios', 'dre-mensal', mes, regime],
    queryFn: async () => (await api.get<{ data: DreDTO }>('/api/v1/relatorios/dre', { params: { mes, regime } })).data.data,
  });
}
