import { useQuery } from '@tanstack/react-query';
import type { LimiteEfetivo } from '@oficina/shared';

import { buscarLimitesDaOs } from '../services/limites.service.js';

/** Limites que valem para quem está logado nesta OS. */
export function useLimitesDaOs(osId: string, enabled = true) {
  return useQuery({ queryKey: ['os', 'limites-desconto', osId], queryFn: () => buscarLimitesDaOs(osId), enabled });
}

const FONTE = { oficina: 'limite da oficina', usuario: 'limite do usuário', cliente: 'limite do cliente' } as const;

/** "Seu limite: 10% (limite do usuário) = 0,1" — os campos de desconto são em fração (0–1). */
export function textoLimite(l: LimiteEfetivo | undefined): string | undefined {
  if (!l) return undefined;
  const br = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  return `Seu limite: ${br(l.limite)}% (${FONTE[l.fonte]}) = ${br(l.limite / 100)}`;
}
