import { Queue, Worker } from 'bullmq';
import type { Prisma, PrismaClient } from '@prisma/client';
import { redis } from '../lib/redis.js';
import { getPrismaClient } from '../lib/prisma-tenant.js';
import { NotificacaoService, buscarUsuariosPorRoles } from '../modules/notificacoes/notificacoes.service.js';

type EstoqueAlertaJobData = {
  tenantSchema: string;
};

export const estoqueAlertaQueue = new Queue<EstoqueAlertaJobData>('estoque-alerta', {
  connection: redis,
});

export async function processarEstoqueAlertas(
  prisma: PrismaClient | Prisma.TransactionClient,
  tenantSchema: string,
) {
  const produtos = await prisma.produto.findMany({
    where: { deletedAt: null, ativo: true },
    select: { id: true, nome: true, unidade: true, estoque: true, estoqueMinimo: true },
  });

  const alertas = produtos.filter((p) => p.estoque.lte(p.estoqueMinimo));
  const destinatarios = await buscarUsuariosPorRoles(prisma, ['OWNER', 'MANAGER']);
  const notificacoes = new NotificacaoService(prisma);

  for (const alerta of alertas) {
    for (const usuarioId of destinatarios) {
      await notificacoes.criar({
        usuarioId,
        tipo: 'ESTOQUE_CRITICO',
        titulo: 'Estoque crítico',
        mensagem: `${alerta.nome} — ${alerta.estoque.toString()} ${alerta.unidade} restantes (mínimo ${alerta.estoqueMinimo.toString()})`,
        link: `/estoque/produtos/${alerta.id}`,
      });
    }

    // eslint-disable-next-line no-console
    console.log(
      `[estoque-alerta] tenant=${tenantSchema} produto=${alerta.nome} estoque=${alerta.estoque.toString()} min=${alerta.estoqueMinimo.toString()} ${alerta.unidade}`,
    );
  }

  return { alertas: alertas.length, notificacoes: alertas.length * destinatarios.length };
}

export async function registerEstoqueAlertaJob() {
  const tenantSchema = process.env.DEV_TENANT_SCHEMA ?? process.env.DATABASE_SCHEMA ?? 'oficina_dev';

  // Agenda diário às 08:00 (cron). Em produção, a iteração por todos tenants virá do schema platform.
  await estoqueAlertaQueue.add(
    'verificar-alertas',
    { tenantSchema },
    { repeat: { pattern: '0 8 * * *' } },
  );

  // Worker local para processar o job e logar alertas.
  // (Notificações WhatsApp serão implementadas no MOD-11.)
  new Worker<EstoqueAlertaJobData>(
    'estoque-alerta',
    async (job) => {
      const prisma = getPrismaClient(job.data.tenantSchema);
      await processarEstoqueAlertas(prisma, job.data.tenantSchema);
    },
    { connection: redis },
  );
}
