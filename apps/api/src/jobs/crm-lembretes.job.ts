import type { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';

import { redis } from '../lib/redis.js';
import { registrarRodadaGlobal, type RodadaGlobalJobData } from './agendamento.js';
import { PreventivaService } from '../modules/preventiva/preventiva.service.js';
import { CobrancaService } from '../modules/financeiro/cobranca.service.js';
import { whatsappQueue } from './whatsapp.job.js';

export const crmLembretesQueue = new Queue<RodadaGlobalJobData>('crm-lembretes', { connection: redis });

/** Lembretes de CRM de UM tenant (cliente Prisma do próprio tenant). */
/** `agora` é injetável: os testes controlam o "hoje" sem depender do relógio. */
export async function verificarLembretesCrm(prisma: PrismaClient, tenantSchema: string, agora: Date = new Date()) {
  const config =
    (await prisma.configuracaoCrm.findFirst()) ??
    (await prisma.configuracaoCrm.create({ data: {} }));

  const hoje = agora;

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
    const cut = new Date(agora.getTime() - dias * 864e5).toISOString();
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

  // 3) Preventivas por validade (W1-10): data prevista − N dias ≤ hoje (SP) ou km previsto − antecedência ≤ km.
  //    Marca LEMBRADA na hora de enfileirar: rodar o job de novo no mesmo dia não reenvia.
  await new PreventivaService(prisma).lembrarVencidas(tenantSchema, agora);

  // 4) Cobrança automática de inadimplentes (W1-6; opcional). Reivindica a interação antes de enfileirar.
  await new CobrancaService(prisma).cobrarAutomaticas(tenantSchema, agora);
}

// Diário às 09:00, em todos os tenants.
export function registerCrmLembretesJob() {
  return registrarRodadaGlobal({
    queue: crmLembretesQueue,
    schedulerId: 'crm-lembretes-diario',
    nomeJob: 'verificar',
    pattern: '0 9 * * *',
    fn: (prisma, schema) => verificarLembretesCrm(prisma, schema),
  });
}
