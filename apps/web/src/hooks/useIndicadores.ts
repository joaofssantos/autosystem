import { useQuery } from '@tanstack/react-query';
import type { IndicadoresDTO } from '@oficina/shared';

import { api } from '../lib/api.js';

/** Indicadores econômicos (W2-5). Sem `de`/`ate`, o servidor devolve os últimos 12 meses até o corrente. */
export function useIndicadores(de?: string, ate?: string) {
  return useQuery({
    queryKey: ['relatorios', 'indicadores', de ?? '', ate ?? ''],
    queryFn: async () =>
      (
        await api.get<{ data: IndicadoresDTO }>('/api/v1/relatorios/indicadores', {
          params: { ...(de ? { de } : {}), ...(ate ? { ate } : {}) },
        })
      ).data.data,
  });
}
