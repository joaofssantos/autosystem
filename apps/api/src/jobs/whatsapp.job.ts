import { Queue, Worker } from 'bullmq';
import { z } from 'zod';

import { redis } from '../lib/redis.js';
import { comClienteTenant } from '../lib/prisma-tenant.js';
import { WhatsappService } from '../lib/whatsapp.js';

const WhatsappJobSchema = z.object({
  tenantSchema: z.string().min(1),
  para: z.string().min(1),
  mensagem: z.string().min(1),
  tipo: z.enum(['texto', 'template', 'documento']).default('texto'),
  clienteId: z.string().uuid().optional(),
  osId: z.string().uuid().optional(),
  interacaoTipo: z.enum(['LEMBRETE', 'ORCAMENTO', 'OS_ENTREGUE', 'ANIVERSARIO', 'PREVENTIVA', 'COBRANCA', 'MANUAL']).default('MANUAL'),
  createdBy: z.string().optional(),
  /** Interação já criada (reivindicada) por quem enfileirou: o worker a reutiliza em vez de criar outra. */
  interacaoId: z.string().uuid().optional(),
});

export type WhatsappJobData = z.infer<typeof WhatsappJobSchema>;

export const whatsappQueue = new Queue<WhatsappJobData>('whatsapp', { connection: redis });

export async function registerWhatsappJob() {
  new Worker<WhatsappJobData>(
    'whatsapp',
    async (job) => {
      const data = WhatsappJobSchema.parse(job.data);
      await comClienteTenant(data.tenantSchema, async (prisma) => {
        const interacao = data.interacaoId
          ? await prisma.interacaoCrm.findUnique({ where: { id: data.interacaoId } })
          : data.clienteId
            ? await prisma.interacaoCrm.create({
                data: {
                  clienteId: data.clienteId,
                  tipo: data.interacaoTipo,
                  canal: 'whatsapp',
                  mensagem: data.mensagem,
                  status: 'ENVIADO',
                  osId: data.osId ?? null,
                  createdBy: data.createdBy ?? null,
                },
              })
            : null;

        try {
          const wa = new WhatsappService();
          await wa.enviar(data.para, data.mensagem, data.tipo);
          if (interacao) {
            await prisma.interacaoCrm.update({ where: { id: interacao.id }, data: { status: 'ENTREGUE' } });
          }
        } catch (e) {
          if (interacao) {
            await prisma.interacaoCrm.update({
              where: { id: interacao.id },
              data: { status: 'ERRO', erro: 'Falha ao enviar WhatsApp' },
            });
          }
        }
      });
    },
    { connection: redis },
  );
}

