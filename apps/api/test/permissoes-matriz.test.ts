import { describe, expect, it } from 'vitest';
import { hasPermission, PERMISSIONS, type Permission } from '@oficina/shared';

// W2-9 / D-W29-6 — matriz papel × permissão nova. Nenhum papel ganha acesso novo.
const PAPEIS = ['owner', 'manager', 'receptionist', 'mechanic', 'customer'] as const;

const ESPERADO: Record<string, readonly string[]> = {
  'custo:ver': ['owner', 'manager'],
  'config:segredos': ['owner'],
  'desconto:acima-limite': ['owner'],
  'registro:restaurar': ['owner'],
  'estoque:importar-nfe': ['owner', 'manager'],
};

describe('W2-9 matriz papel × permissão', () => {
  for (const [permissao, papeis] of Object.entries(ESPERADO)) {
    for (const papel of PAPEIS) {
      it(`${permissao} × ${papel} = ${papeis.includes(papel)}`, () => {
        expect(hasPermission(papel, permissao as Permission)).toBe(papeis.includes(papel));
      });
    }
  }

  it('as permissões antigas continuam com os mesmos papéis (sem acesso novo)', () => {
    expect(PERMISSIONS['estoque:read']).toEqual(['owner', 'manager', 'receptionist', 'mechanic']);
    expect(PERMISSIONS['estoque:write']).toEqual(['owner', 'manager']);
    expect(PERMISSIONS['config:read']).toEqual(['owner', 'manager']);
    expect(PERMISSIONS['config:write']).toEqual(['owner']);
    expect(PERMISSIONS['cliente:delete']).toEqual(['owner', 'manager']);
  });
});
