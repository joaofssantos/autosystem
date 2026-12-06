import { Button, Stack, Typography } from '@mui/material';

import {
  calcularMargens,
  calcularPrecoVenda,
  ERRO_MARGEM_MAXIMA,
  PRECO_PRODUTO_MAXIMO,
  type MetodoPreco,
} from '@oficina/shared';
import { formatBRL } from '../../../lib/money.js';

const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const formatPct = (v: number | null) => (v === null ? '—' : `${pct.format(v)}%`);

export const MSG_TETO = 'O valor precisa ser menor que R$ 1 trilhão';

/** E1: valor digitado no teto do produto ou acima (o teto é exclusivo) — a tela avisa em vez de calcular (e quebrar). */
export function acimaDoTeto(v: unknown): boolean {
  if (v === '' || v === null || v === undefined) return false;
  const n = Number(v);
  return Number.isFinite(n) ? n >= PRECO_PRODUTO_MAXIMO : true;
}

/** Campo numérico do formulário → number, ou null se vazio/inválido/no teto ou acima. */
export function numeroDoCampo(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < PRECO_PRODUTO_MAXIMO ? n : null;
}

/** Margem real e preço sugerido, ao vivo, enquanto se digita custo, lucro e preço. */
export function Precificacao(props: {
  custo: unknown;
  lucro: unknown;
  precoVenda: unknown;
  metodo: MetodoPreco | undefined;
  /** O preço do campo não será enviado: o servidor recalcula ao salvar. */
  recalcula: boolean;
  onUsar: (preco: number) => void;
}) {
  const custo = numeroDoCampo(props.custo) ?? 0;
  const lucro = numeroDoCampo(props.lucro);
  const pv = numeroDoCampo(props.precoVenda);
  const teto = acimaDoTeto(props.custo) || acimaDoTeto(props.precoVenda);
  const margens = pv === null || teto ? { margem: null, markup: null } : calcularMargens(custo, pv);
  const invalido = lucro !== null && props.metodo === 'MARGEM' && lucro >= 100;
  const sugerido =
    lucro === null || !props.metodo || invalido || teto || lucro > 1000
      ? null
      : calcularPrecoVenda(custo, lucro, props.metodo);

  return (
    <Stack spacing={0.5} alignItems="flex-start">
      <Typography variant="body2" data-testid="margem-real">
        Margem real: {formatPct(margens.margem)} · Markup real: {formatPct(margens.markup)}
      </Typography>
      {invalido ? (
        <Typography variant="body2" color="error">
          {ERRO_MARGEM_MAXIMA}
        </Typography>
      ) : null}
      {sugerido !== null ? (
        <>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" data-testid="preco-sugerido">
              Preço sugerido ({props.metodo === 'MARGEM' ? 'margem' : 'markup'}): {formatBRL(sugerido)}
            </Typography>
            <Button size="small" onClick={() => props.onUsar(sugerido)}>
              Usar preço sugerido
            </Button>
          </Stack>
          {props.recalcula ? (
            <Typography variant="caption" color="text.secondary">
              Sem alterar o preço de venda, ele será recalculado ao salvar: {formatBRL(sugerido)}.
            </Typography>
          ) : null}
        </>
      ) : null}
    </Stack>
  );
}
