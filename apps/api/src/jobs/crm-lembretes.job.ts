import type { PrismaClient } from '@prisma/client';
import { Queue, Worker } from 'bullmq';

import { redis } from '../lib/redis.js';
import { falharSeAlgumTenantFalhou, getPrismaClient, paraCadaTenant } from '../lib/prisma-tenant.js';
import { whatsappQueue } from './whatsapp.job.js';

// `tenantSchema` ausente = rodada agendada para todos os tenants.
type CrmLembretesJobData = {
  tenantSchema?: string;
};

export const crmLembretesQueue = new Queue<CrmLembretesJobData>('crm-lembretes', { connection: redis });

/** Lembretes de CRM de UM tenant (cliente Prisma do próprio tenant). */
export async function verificarLembretesCrm(prisma: PrismaClient, tenantSchema: string) {
  const config =
    (await prisma.configuracaoCrm.findFirst()) ??
    (await prisma.configuracaoCrm.create({ data: {} }));

  const hoje = new Date();

  // 1) Aniversariantes (opcional; depende de Cliente.dataNascimento)
  if (config.lembreteAniversario) {
    const month = hoje.getUTCMonth() + 1;
    const day = hoje.getUTCDate();
    const aniversariantes = await prisma.$queryRaw<Array<{ id: string; nome: string; whatsapp: string | null }>>`
      SELECT c.id, c.nome, c.whatsapp
      FROM clientes c
      WHERE c.data_nascimento IS NOT NULL
        AND EXTRACT(MONTH FROM c.data_nascimento) = ${month}
        AND EXTRACT(DAY FROM c.data_nascimento) = ${day}
        AND c.deleted_at IS NULL AND c.ativo = true
    `;
    for (const cliente of aniversariantes) {
      if (!cliente.whatsapp) continue;
      await whatsappQueue.add('enviar', {
        tenantSchema,
        para: cliente.whatsapp,
        mensagem: config.mensagemAniversario.replace('{nome}', cliente.nome),
        tipo: 'texto',
        clienteId: cliente.id,
        interacaoTipo: 'ANIVERSARIO',
      });
    }
  }

  // 2) Inatividade (simplificado: último OS > diasInatividade)
  if (config.lembreteInatividade) {
    const dias = config.diasInatividade;
    const cut = new Date(Date.now() - dias * 864e5).toISOString();
    const inativos = await prisma.$queryRaw<Array<{ id: string; nome: string; whatsapp: string | null }>>`
      WITH ultima_os AS (
        SELECT o.cliente_id, MAX(o.created_at) AS ultima
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL
        GROUP BY o.cliente_id
      )
      SELECT c.id, c.nome, c.whatsapp
      FROM clientes c
      LEFT JOIN ultima_os u ON u.cliente_id = c.id
      WHERE c.deleted_at IS NULL AND c.ativo = true
        AND (u.ultima IS NULL OR u.ultima < ${cut}::timestamptz)
    `;
    for (const cliente of inativos) {
      if (!cliente.whatsapp) continue;
      await whatsappQueue.add('enviar', {
        tenantSchema,
        para: cliente.whatsapp,
        mensagem: `Olá ${cliente.nome}, já faz um tempo! Que tal uma revisão?`,
        tipo: 'texto',
        clienteId: cliente.id,
        interacaoTipo: 'LEMBRETE',
      });
    }
  }

  // 3) Revisão por KM (placeholder: depende de regras de revisão/veículo)
  // Implementação completa será refinada conforme módulo de pesquisa + regras de revisão.
}

export async function registerCrmLembretesJob() {
  await crmLembretesQueue.add('verificar', {}, { repeat: { pattern: '0 9 * * *' } });

  new Worker<CrmLembretesJobData>(
    'crm-lembretes',
    async (job) => {
      if (job.data.tenantSchema) {
        return verificarLembretesCrm(getPrismaClient(job.data.tenantSchema), job.data.tenantSchema);
      }
      const res = await paraCadaTenant((prisma, schema) => verificarLembretesCrm(prisma, schema), { nome: 'crm-lembretes' });
      falharSeAlgumTenantFalhou('crm-lembretes', res);
    },
    { connection: redis },
  );
}
