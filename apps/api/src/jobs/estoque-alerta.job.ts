import type { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';

import { redis } from '../lib/redis.js';
import { registrarRodadaGlobal, type RodadaGlobalJobData } from './agendamento.js';

export const estoqueAlertaQueue = new Queue<RodadaGlobalJobData>('estoque-alerta', {
  connection: redis,
});

/** Alertas de estoque mínimo de UM tenant. */
export async function verificarAlertasEstoque(prisma: PrismaClient, tenantSchema: string) {
  const produtos = await prisma.produto.findMany({
    where: { deletedAt: null, ativo: true },
    select: { id: true, nome: true, unidade: true, estoque: true, estoqueMinimo: true },
  });

  const alertas = produtos.filter((p) => p.estoque.lte(p.estoqueMinimo));
  for (const a of alertas) {
    // eslint-disable-next-line no-console
    console.log(
      `[estoque-alerta] tenant=${tenantSchema} produto=${a.nome} estoque=${a.estoque.toString()} min=${a.estoqueMinimo.toString()} ${a.unidade}`,
    );
  }
  return alertas.length;
}

// Diário às 08:00, em todos os tenants. Só loga (notificações WhatsApp ficam para o MOD-11).
export function registerEstoqueAlertaJob() {
  return registrarRodadaGlobal({
    queue: estoqueAlertaQueue,
    schedulerId: 'estoque-alerta-diario',
    nomeJob: 'verificar-alertas',
    pattern: '0 8 * * *',
    fn: (prisma, schema) => verificarAlertasEstoque(prisma, schema),
  });
}
