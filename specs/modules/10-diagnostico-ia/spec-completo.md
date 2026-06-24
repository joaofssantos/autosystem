# MOD-10 — Diagnóstico IA

> **Dependências:** Foundation, MOD-01, MOD-05, MOD-09
> **Bloqueado por:** MOD-05 (OS) e MOD-09 (dadosTecnicos do veículo)
> **Bloqueia:** Nenhum

---

## spec.md — Regras de Negócio

### Conceito
Interface de chat entre o mecânico e a IA (Claude claude-sonnet-4-20250514), contextualizada com:
- Dados completos do veículo (marca, modelo, ano, km, dadosTecnicos)
- Histórico de OS anteriores do veículo
- DTCs informados pelo mecânico via scanner
- Sintomas descritos em linguagem natural
- Fotos do problema (opcional)

A IA responde como um "consultor técnico sênior", guiando o mecânico com:
- Diagnóstico provável por ordem de probabilidade
- Perguntas de investigação estruturadas
- Passo a passo de testes (ex: teste de pressão, verificação de tensão)
- Referências a literatura técnica (normas ABNT, manuais do fabricante)
- Alertas de segurança quando relevante

### Sessão de diagnóstico
- Vinculada a uma OS específica
- Histórico de mensagens persistido em `DiagnosticoIa.historico` (JSON)
- Uma OS pode ter múltiplas sessões (ex: problema recorrente)
- Status: EM_ANDAMENTO → CONCLUIDO (marcado pelo mecânico)
- Mecânico pode reabrir sessão concluída

### System prompt (contexto enviado à IA)
```
Você é um consultor técnico automotivo sênior com 30 anos de experiência.
Você está auxiliando um mecânico no diagnóstico do seguinte veículo:

VEÍCULO: {marca} {modelo} {ano} — {km} km
MOTOR: {motor} {cilindradas}cc
COMBUSTÍVEL: {combustivel}
ÓLEO RECOMENDADO: {oleoMotor}
CÂMBIO: {cambio}

HISTÓRICO DE SERVIÇOS ANTERIORES:
{historico_os}

DTCs INFORMADOS: {dtcs}

SINTOMAS RELATADOS: {sintomas}

Regras de comportamento:
1. Faça perguntas de investigação antes de concluir um diagnóstico
2. Apresente hipóteses em ordem de probabilidade (mais provável primeiro)
3. Indique testes específicos com valores esperados (ex: "pressão do sistema: 2.8 bar")
4. Alerte sobre riscos de segurança quando relevante
5. Cite referências técnicas quando possível
6. Use linguagem técnica mas acessível para o mecânico
7. Nunca invente especificações — diga "verificar manual" se não souber
```

### Streaming de resposta
- Respostas longas via Server-Sent Events (SSE)
- Frontend exibe resposta sendo digitada em tempo real
- Job BullMQ para análises que envolvem processamento de imagem

### Limites
- Máximo de 50 mensagens por sessão (proteção de custo)
- Máximo de 3 fotos por mensagem
- Fotos redimensionadas para 1280px max antes do envio à API

---

## api.md — Rotas

```
GET  /api/v1/os/:osId/diagnosticos
  → lista sessões de diagnóstico da OS

POST /api/v1/os/:osId/diagnosticos
  { dtcs: string[], sintomas: string }
  → cria nova sessão → { diagnosticoId }

GET  /api/v1/diagnosticos/:id
  → detalhes da sessão com histórico completo

POST /api/v1/diagnosticos/:id/mensagem
  { conteudo: string, fotos?: string[] }
  → SSE stream da resposta da IA
  Content-Type: text/event-stream

POST /api/v1/diagnosticos/:id/concluir
  → status CONCLUIDO

POST /api/v1/diagnosticos/:id/reabrir
  → status EM_ANDAMENTO
```

### Implementação SSE + Anthropic API

```typescript
// modules/diagnostico/diagnostico.service.ts
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export class DiagnosticoService {
  constructor(private prisma: PrismaClient) {}

  async enviarMensagem(
    diagnosticoId: string,
    conteudo: string,
    fotos: string[],
    reply: FastifyReply
  ) {
    const diagnostico = await this.prisma.diagnosticoIa.findUnique({
      where: { id: diagnosticoId },
      include: {
        ordemServico: {
          include: { veiculo: true }
        }
      }
    });

    if (!diagnostico) throw new NotFoundError('Diagnóstico não encontrado');
    if (diagnostico.status === 'CONCLUIDO') {
      throw new BusinessRuleError('Sessão concluída. Reabra para continuar.');
    }

    const historico = diagnostico.historico as MensagemChat[];
    if (historico.length >= 50) {
      throw new BusinessRuleError('Limite de 50 mensagens atingido nesta sessão.');
    }

    // Montar nova mensagem do usuário
    const novaMensagem: MensagemChat = {
      role: 'user',
      content: fotos.length > 0
        ? [
            ...fotos.map(url => ({ type: 'image', source: { type: 'url', url } })),
            { type: 'text', text: conteudo }
          ]
        : conteudo,
      timestamp: new Date().toISOString(),
    };

    const systemPrompt = this.buildSystemPrompt(diagnostico);
    const messages = [...historico, novaMensagem].map(m => ({
      role: m.role,
      content: m.content,
    }));

    // SSE headers
    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');

    // Stream da API Anthropic
    let respostaCompleta = '';
    const stream = await anthropic.messages.stream({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      system: systemPrompt,
      messages,
    });

    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        const texto = chunk.delta.text;
        respostaCompleta += texto;
        reply.raw.write(`data: ${JSON.stringify({ texto })}\n\n`);
      }
    }

    reply.raw.write('data: [DONE]\n\n');
    reply.raw.end();

    // Persistir histórico atualizado
    const respostaMensagem: MensagemChat = {
      role: 'assistant',
      content: respostaCompleta,
      timestamp: new Date().toISOString(),
    };

    await this.prisma.diagnosticoIa.update({
      where: { id: diagnosticoId },
      data: {
        historico: [...historico, novaMensagem, respostaMensagem] as any,
      }
    });
  }

  private buildSystemPrompt(diagnostico: any): string {
    const v = diagnostico.ordemServico.veiculo;
    const dt = v.dadosTecnicos ?? {};
    return `Você é um consultor técnico automotivo sênior com 30 anos de experiência.
Você está auxiliando um mecânico no diagnóstico do seguinte veículo:

VEÍCULO: ${v.marca} ${v.modelo} ${v.ano} — ${v.km} km
MOTOR: ${dt.motor ?? 'não informado'} ${dt.cilindradas ? dt.cilindradas + 'cc' : ''}
COMBUSTÍVEL: ${v.combustivel ?? dt.combustivel ?? 'não informado'}
ÓLEO RECOMENDADO: ${dt.oleoMotor ?? 'verificar manual'}
CÂMBIO: ${dt.cambio ?? 'não informado'}

DTCs INFORMADOS: ${diagnostico.dtcs?.join(', ') || 'nenhum'}
SINTOMAS: ${diagnostico.sintomas || 'não descritos'}

Regras:
1. Faça perguntas de investigação antes de concluir diagnóstico
2. Hipóteses em ordem de probabilidade
3. Testes com valores esperados
4. Alerte riscos de segurança
5. Cite referências técnicas quando possível
6. Nunca invente especificações`;
  }
}
```

---

## ui.md — Interface

### Páginas

**`/os/:id/diagnostico`** — acessado direto da página da OS

**Layout:**
- Painel esquerdo (30%): dados do veículo, DTCs informados, histórico de OS resumido
- Painel direito (70%): chat interface

### Componentes

**`<DiagnosticoChat />`** — interface principal do chat:
- Lista de mensagens com diferenciação visual usuário/IA
- Resposta da IA com Markdown renderizado (títulos, listas, código)
- Indicador de digitação enquanto IA responde (streaming)
- Input com textarea + botão de foto + botão enviar

**`<DtcInput />`** — input de múltiplos DTCs (chips adicionáveis: P0300, P0171...)

**`<MensagemUsuario />`** — bolha de chat do mecânico (direita, azul)

**`<MensagemIA />`** — bolha de chat da IA (esquerda, cinza) com:
- Markdown renderizado (`react-markdown`)
- Seções colapsáveis para respostas longas
- Botão "Copiar" no hover

**`<FotoAnexo />`** — thumbnail clicável com remoção antes de enviar

**`<DiagnosticoHeader />`** — dados do veículo + status da sessão + botão concluir

### Estados especiais
- Streaming em andamento: cursor piscando no final da resposta
- Limite de mensagens próximo: aviso em amarelo ao chegar em 45/50
- Sessão concluída: banner + botão "Reabrir sessão"
- Erro de API: mensagem de erro inline + botão retentar

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/10-diagnostico-ia/spec-completo.md

Dependências prontas: MOD-05 (OS), MOD-09 (dadosTecnicos no Veiculo).

Tarefa: Implementar MOD-10 completo.
Ordem:
1. Instalar @anthropic-ai/sdk em apps/api
2. DiagnosticoService com SSE streaming
3. Rotas Fastify (atenção: rota de mensagem usa reply.raw para SSE)
4. Hooks React Query + hook useSSE customizado para streaming
5. DiagnosticoChat com renderização de Markdown
6. DtcInput com chips

Variável de ambiente necessária:
ANTHROPIC_API_KEY (obrigatório — sem fallback)

A rota POST /diagnosticos/:id/mensagem não usa reply.send() padrão
— usa reply.raw diretamente para SSE. Não aplicar serialização do Fastify.

Executar checklist GLOBAL_SKILL ao finalizar.
```