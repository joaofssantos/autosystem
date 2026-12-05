import { useQuery } from '@tanstack/react-query';
import type { VisaoFinanceiraDTO } from '@oficina/shared';

import { api } from '../lib/api.js';

/** Visão do mês. Sem `mes`, o servidor responde o mês corrente. A chave 'financeiro' é invalidada por baixas/lançamentos. */
export function useVisaoFinanceira(mes?: string) {
  return useQuery({
    queryKey: ['financeiro', 'visao', mes ?? 'atual'],
    queryFn: async () =>
      (await api.get<{ data: VisaoFinanceiraDTO }>('/api/v1/financeiro/visao', { params: mes ? { mes } : {} })).data.data,
  });
}
