import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { getPrismaClient } from '../src/lib/prisma-tenant.js';
import { corrigirTotalDesconto } from '../src/modules/os/corrigir-total-desconto.js';

// specs/os-total-desconto: o script alinha `total` à fórmula e é idempotente (2ª execução = 0 linhas).

const prisma = getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev');

describe('corrigirTotalDesconto', () => {
  it('corrige OS com total divergente e a 2ª execução não altera nada', async () => {
    const cliente = await prisma.cliente.create({ data: { tipo: 'PF', nome: 'Cliente correção total' } });
    const hex = randomUUID().replace(/-/g, '');
    const placa = `${String.fromCharCode(65 + (parseInt(hex[0], 16) % 26))}${String.fromCharCode(65 + (parseInt(hex[1], 16) % 26))}${String.fromCharCode(65 + (parseInt(hex[2], 16) % 26))}${parseInt(hex[3], 16) % 10}${String.fromCharCode(65 + (parseInt(hex[4], 16) % 26))}${parseInt(hex[5], 16) % 10}${parseInt(hex[6], 16) % 10}`;
    const veiculo = await prisma.veiculo.create({
      data: { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2020 },
    });
    const numero = `T${randomUUID().slice(0, 8)}`;
    const os = await prisma.ordemServico.create({
      data: {
        numero,
        kmEntrada: 1000,
        clienteId: cliente.id,
        veiculoId: veiculo.id,
        status: 'ABERTA',
        createdBy: 'test',
        desconto: 0.2,
        totalPecas: 500,
        totalMaoObra: 0,
        total: 500, // divergente: deveria ser 400
      },
    });

    const primeira = await corrigirTotalDesconto(prisma);
    expect(primeira).toBeGreaterThanOrEqual(1);
    const corrigida = await prisma.ordemServico.findUniqueOrThrow({ where: { id: os.id } });
    expect(corrigida.total.toNumber()).toBeCloseTo(400, 2);

    expect(await corrigirTotalDesconto(prisma)).toBe(0);
    const depois = await prisma.ordemServico.findUniqueOrThrow({ where: { id: os.id } });
    expect(depois.total.toNumber()).toBeCloseTo(400, 2);
  });
});
