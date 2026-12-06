import { createElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { OsDocument } from '../../web/src/pdf/OsDocument.js';

// A3 (anexo da W1-7): o PDF da OS marca os reprovados e soma só os aprovados.
// Expande a árvore do documento (primitivas do react-pdf são tags) e devolve o texto de cada linha/bloco.

type El = ReactElement<{ children?: ReactNode; style?: unknown }>;

function textos(no: ReactNode, saida: Array<{ texto: string; style: unknown }>): string {
  if (no == null || typeof no === 'boolean') return '';
  if (typeof no === 'string' || typeof no === 'number') return String(no);
  if (Array.isArray(no)) return no.map((n) => textos(n, saida)).join('');
  const el = no as El;
  if (typeof el.type === 'function') return textos((el.type as (p: unknown) => ReactNode)(el.props), saida);
  const texto = textos(el.props.children, saida);
  saida.push({ texto, style: el.props.style });
  return texto;
}

const item = (id: string, descricao: string, aprovado: boolean, total: string, grupoId: string | null) => ({
  id,
  descricao,
  aprovado,
  total,
  grupoId,
  tipo: 'MAO_OBRA',
  quantidade: '1',
  precoUnitario: total,
  desconto: '0',
  fornecidoPeloCliente: false,
});

describe('OsDocument', () => {
  it('marca os reprovados e o subtotal soma só os aprovados', () => {
    const os = {
      numero: 'OS-0001',
      status: 'APROVADA',
      createdAt: '2026-12-05T12:00:00.000Z',
      kmEntrada: 1000,
      totalPecas: '0',
      totalMaoObra: '400',
      total: '400',
      grupos: [{ id: 'g1', nome: 'Revisão', ordem: 0 }],
      itens: [
        item('a', 'Alinhamento', true, '100', 'g1'),
        item('b', 'Polimento', false, '999', 'g1'),
        item('c', 'Diagnóstico', true, '300', null),
      ],
    };
    const blocos: Array<{ texto: string; style: unknown }> = [];
    const tudo = textos(createElement(OsDocument, { os: os as never }), blocos);

    const linha = (descricao: string) => blocos.find((b) => b.texto.startsWith(descricao) && b.texto.includes('R$'))!;
    expect(linha('Polimento').texto).toContain('(NÃO APROVADO)');
    expect(JSON.stringify(linha('Polimento').style)).toContain('line-through');
    expect(linha('Alinhamento').texto).not.toContain('NÃO APROVADO');
    expect(JSON.stringify(linha('Alinhamento').style)).not.toContain('line-through');

    expect(tudo).toContain('RevisãoSubtotal: R$ 100.00');
    expect(tudo).toContain('ItensSubtotal: R$ 300.00');
    expect(tudo).toContain('Total geralR$ 400.00');
  });

  it('W3-B: o bloco de entrada mostra tipo, tanque e controle interno (e some quando não há nenhum)', () => {
    const base = {
      numero: 'OS-0002', status: 'ABERTA', createdAt: '2026-12-05T12:00:00.000Z', kmEntrada: 10,
      totalPecas: '0', totalMaoObra: '0', total: '0', grupos: [], itens: [],
    };
    const tudo = (os: object) => textos(createElement(OsDocument, { os: os as never }), []);
    const com = tudo({ ...base, tipoOs: { id: 't', nome: 'Funilaria' }, nivelTanque: 'QUARTO', controleInterno: 'ETQ-77' });
    expect(com).toContain('Tipo: Funilaria');
    expect(com).toContain('Tanque: 1/4');
    expect(com).toContain('Controle interno: ETQ-77');
    const sem = tudo(base);
    expect(sem).not.toContain('Tanque');
    expect(sem).not.toContain('Controle interno');
  });
});
