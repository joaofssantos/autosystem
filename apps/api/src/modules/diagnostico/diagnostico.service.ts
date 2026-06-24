import type { FastifyReply } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';

import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import { env } from '../../lib/env.js';
import type { MensagemChat } from './diagnostico.types.js';

type CriarDiagnosticoInput = {
  dtcs: string[];
  sintomas: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function safeString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function extractTextFromContent(content: MensagemChat['content']): string {
  if (typeof content === 'string') return content;
  const parts = content.filter((p) => p.type === 'text') as Array<{ type: 'text'; text: string }>;
  return parts.map((p) => p.text).join('\n');
}

export class DiagnosticoService {
  constructor(private prisma: PrismaClient) {}

  async listar(osId: string) {
    const items = await this.prisma.diagnosticoIa.findMany({
      where: { ordemServicoId: osId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, dtcs: true, sintomas: true, createdAt: true, updatedAt: true, createdBy: true },
    });
    return { data: items };
  }

  async criar(osId: string, data: CriarDiagnosticoInput, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      select: { id: true },
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    const diagnostico = await this.prisma.diagnosticoIa.create({
      data: {
        ordemServicoId: osId,
        dtcs: data.dtcs,
        sintomas: data.sintomas,
        historico: [] as unknown as Prisma.InputJsonValue,
        createdBy: userId,
      },
      select: { id: true },
    });

    return { data: { diagnosticoId: diagnostico.id } };
  }

  async buscarPorId(id: string) {
    const diagnostico = await this.prisma.diagnosticoIa.findFirst({
      where: { id },
      include: {
        ordemServico: {
          include: { veiculo: true },
        },
      },
    });
    if (!diagnostico) throw new NotFoundError('Diagnóstico não encontrado');

    const veiculoId = diagnostico.ordemServico?.veiculo?.id ?? null;
    const historicoOs = veiculoId
      ? await this.prisma.ordemServico.findMany({
          where: { veiculoId, deletedAt: null, NOT: { id: diagnostico.ordemServicoId } },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, numero: true, status: true, createdAt: true, entregueEm: true, total: true },
        })
      : [];

    return { data: { ...diagnostico, historicoOs } };
  }

  async concluir(id: string, userId: string) {
    const diagnostico = await this.prisma.diagnosticoIa.findFirst({ where: { id } });
    if (!diagnostico) throw new NotFoundError('Diagnóstico não encontrado');
    if (diagnostico.status === 'CONCLUIDO') {
      throw new BusinessRuleError('Sessão já está concluída.');
    }
    const updated = await this.prisma.diagnosticoIa.update({
      where: { id },
      data: { status: 'CONCLUIDO' },
      select: { id: true, status: true, updatedAt: true },
    });
    return { data: updated, message: 'Sessão concluída' };
  }

  async reabrir(id: string, userId: string) {
    const diagnostico = await this.prisma.diagnosticoIa.findFirst({ where: { id } });
    if (!diagnostico) throw new NotFoundError('Diagnóstico não encontrado');
    if (diagnostico.status !== 'CONCLUIDO') {
      throw new BusinessRuleError('Sessão não está concluída.');
    }
    const updated = await this.prisma.diagnosticoIa.update({
      where: { id },
      data: { status: 'EM_ANDAMENTO' },
      select: { id: true, status: true, updatedAt: true },
    });
    return { data: updated, message: 'Sessão reaberta' };
  }

  async enviarMensagem(id: string, conteudo: string, fotos: string[] | undefined, reply: FastifyReply) {
    if (!env.ANTHROPIC_API_KEY) {
      throw new BusinessRuleError('ANTHROPIC_API_KEY não configurado');
    }

    const diagnostico = await this.prisma.diagnosticoIa.findFirst({
      where: { id },
      include: {
        ordemServico: {
          include: { veiculo: true },
        },
      },
    });
    if (!diagnostico) throw new NotFoundError('Diagnóstico não encontrado');
    if (diagnostico.status === 'CONCLUIDO') {
      throw new BusinessRuleError('Sessão concluída. Reabra para continuar.');
    }

    const historico = (diagnostico.historico ?? []) as unknown as MensagemChat[];
    if (historico.length >= 50) {
      throw new BusinessRuleError('Limite de 50 mensagens atingido nesta sessão.');
    }

    const fotosSafe = (fotos ?? []).slice(0, 3);

    const novaMensagem: MensagemChat = {
      role: 'user',
      content:
        fotosSafe.length > 0
          ? [
              ...fotosSafe.map((url) => ({ type: 'image' as const, source: { type: 'url' as const, url } })),
              { type: 'text', text: conteudo },
            ]
          : conteudo,
      timestamp: nowIso(),
    };

    const system = await this.buildSystemPrompt({
      ordemServicoId: diagnostico.ordemServicoId,
      dtcs: diagnostico.dtcs,
      sintomas: diagnostico.sintomas ?? null,
    });

    const anthropicMod = (await import('@anthropic-ai/sdk')) as unknown as {
      default: new (opts: { apiKey: string }) => {
        messages: {
          stream: (input: {
            model: string;
            max_tokens: number;
            system: string;
            messages: Array<{ role: 'user' | 'assistant'; content: unknown }>;
          }) => Promise<AsyncIterable<unknown>>;
        };
      };
    };
    const anthropic = new anthropicMod.default({ apiKey: env.ANTHROPIC_API_KEY });

    // SSE headers
    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');

    let respostaCompleta = '';

    const messages = [...historico, novaMensagem].map((m) => ({ role: m.role, content: m.content })) as Array<{
      role: 'user' | 'assistant';
      content: unknown;
    }>;

    const stream = await anthropic.messages.stream({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      system,
      messages,
    });

    for await (const chunk of stream) {
      const c = chunk as { type?: string; delta?: { type?: string; text?: string } };
      if (c.type === 'content_block_delta' && c.delta?.type === 'text_delta' && typeof c.delta.text === 'string') {
        const texto = c.delta.text;
        respostaCompleta += texto;
        reply.raw.write(`data: ${JSON.stringify({ texto })}\n\n`);
      }
    }

    reply.raw.write('data: [DONE]\n\n');
    reply.raw.end();

    const respostaMensagem: MensagemChat = {
      role: 'assistant',
      content: respostaCompleta,
      timestamp: nowIso(),
    };

    const historicoAtualizado = [...historico, novaMensagem, respostaMensagem] as unknown as Prisma.InputJsonValue;

    await this.prisma.diagnosticoIa.update({
      where: { id },
      data: { historico: historicoAtualizado },
      select: { id: true },
    });
  }

  private async buildSystemPrompt(input: {
    ordemServicoId: string;
    dtcs: string[];
    sintomas: string | null;
  }): Promise<string> {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: input.ordemServicoId, deletedAt: null },
      include: { veiculo: true },
    });
    if (!os || !os.veiculo) throw new NotFoundError('OS/veículo não encontrados');

    const v = os.veiculo;
    const dt = (v.dadosTecnicos ?? {}) as Record<string, unknown>;

    const historicoOs = await this.prisma.ordemServico.findMany({
      where: { veiculoId: v.id, deletedAt: null, NOT: { id: os.id } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { numero: true, status: true, createdAt: true, entregueEm: true, total: true },
    });

    const historicoOsText =
      historicoOs.length === 0
        ? '—'
        : historicoOs
            .map((o) => {
              const when = o.entregueEm ? o.entregueEm.toISOString().slice(0, 10) : o.createdAt.toISOString().slice(0, 10);
              return `- ${o.numero} (${o.status}) em ${when} total R$ ${o.total.toString()}`;
            })
            .join('\n');

    const motor = safeString(dt.motor);
    const cilindradas = typeof dt.cilindradas === 'number' ? `${dt.cilindradas}cc` : '';
    const combustivel = safeString(v.combustivel) || safeString(dt.combustivel) || 'não informado';
    const oleoMotor = safeString(dt.oleoMotor) || 'verificar manual';
    const cambio = safeString(dt.cambio) || 'não informado';

    const dtcs = input.dtcs.length ? input.dtcs.join(', ') : 'nenhum';
    const sintomas = input.sintomas ?? 'não descritos';

    return `Você é um consultor técnico automotivo sênior com 30 anos de experiência.
Você está auxiliando um mecânico no diagnóstico do seguinte veículo:

VEÍCULO: ${v.marca} ${v.modelo} ${v.ano} — ${v.km} km
MOTOR: ${motor || 'não informado'} ${cilindradas}
COMBUSTÍVEL: ${combustivel}
ÓLEO RECOMENDADO: ${oleoMotor}
CÂMBIO: ${cambio}

HISTÓRICO DE SERVIÇOS ANTERIORES:
${historicoOsText}

DTCs INFORMADOS: ${dtcs}

SINTOMAS RELATADOS: ${sintomas}

Regras de comportamento:
1. Faça perguntas de investigação antes de concluir um diagnóstico
2. Apresente hipóteses em ordem de probabilidade (mais provável primeiro)
3. Indique testes específicos com valores esperados (ex: "pressão do sistema: 2.8 bar")
4. Alerte sobre riscos de segurança quando relevante
5. Cite referências técnicas quando possível
6. Use linguagem técnica mas acessível para o mecânico
7. Nunca invente especificações — diga "verificar manual" se não souber`;
  }
}
