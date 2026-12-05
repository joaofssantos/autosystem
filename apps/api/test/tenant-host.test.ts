import { describe, expect, it } from 'vitest';

import { resolveSchemaFromHost } from '../src/lib/tenant-host.js';

// `a-b` e `a_b` caíam no mesmo schema `oficina_a_b`. `_` não é válido em hostname: é recusado (404),
// então o mapeamento subdomínio → schema é injetivo.

describe('resolveSchemaFromHost', () => {
  it('hífen vira `_` no schema', () => {
    expect(resolveSchemaFromHost('a-b.oficina.test:443')).toBe('oficina_a_b');
    expect(resolveSchemaFromHost('Alfa.oficina.test')).toBe('oficina_alfa');
  });

  it('subdomínio com `_` é recusado como oficina inexistente (nunca cai no tenant padrão)', () => {
    for (const host of ['a_b.oficina.test', 'A_B.oficina.test', '_.oficina.test']) {
      expect(() => resolveSchemaFromHost(host), host).toThrow('Oficina não encontrada');
    }
  });

  it('sem subdomínio de oficina → null', () => {
    for (const host of ['localhost:3333', 'www.x.com', 'app.x.com', '']) expect(resolveSchemaFromHost(host)).toBeNull();
  });
});
