# MOD-11 — CRM & Retenção

> **Dependências:** Foundation, MOD-01, MOD-05
> **Bloqueado por:** MOD-05
> **Bloqueia:** Nenhum

---

## spec.md — Regras de Negócio

### Portal do Cliente
- URL pública por tenant: `{slug}.sistema.com.br/portal`
- Autenticação por telefone/WhatsApp (OTP via WhatsApp — sem Clerk)
- Cliente vê apenas suas próprias OS
- Funcionalidades: acompanhar status, aprovar orçamento, histórico de serviços
- Aprovação de orçamento transita OS de AGUARDANDO_APROVACAO → APROVADA automaticamente

### Lembretes Automáticos
Regras configuráveis pelo gestor da oficina:

| Trigger | Mensagem | Canal |
|---|---|---|
| OS entregue + X dias | "Como está seu veículo? Precisando de algo?" | WhatsApp |
| Último serviço > 90 dias | "Já faz um tempo! Que tal uma revisão?" | WhatsApp |
| KM estimado próximo da revisão | "Seu veículo deve estar próximo dos XKm" | WhatsApp |
| Aniversário do cliente | "Feliz aniversário! Desconto especial hoje" | WhatsApp |

- Cálculo de KM estimado: `km_saida + (dias_passados * km_medio_dia)`
- `km_medio_dia` calculado pelo histórico de OS do veículo
- Jobs BullMQ com cron diário verificando gatilhos

### Integração WhatsApp
- Provedor: Evolution API (self-hosted, gratuito) ou Twilio WhatsApp API
- Configurável via env: `WHATSAPP_PROVIDER`, `WHATSAPP_API_URL`, `WHATSAPP_API_KEY`
- Tipos de mensagem: texto simples, template com variáveis, PDF como documento
- Envio de OS: PDF anexado como documento no WhatsApp
- Envio de orçamento: mensagem com link para aprovação no portal

### Segmentação de Clientes
- **Ativos:** OS nos últimos 90 dias
- **Em risco:** última OS entre 90 e 180 dias
- **Inativos:** última OS > 180 dias
- **VIP:** receita total acima do percentil 80 do tenant

### Histórico de Interações
- Toda mensagem enviada (WhatsApp, portal) registrada em `InteracaoCrm`
- Status de entrega: enviado, entregue, lido, erro
- Permite auditar comunicações com o cliente

---

## api.md — Rotas

```
// Internas (autenticadas)
GET  /api/v1/crm/segmentos
  → { ativos, emRisco, inativos, vip } com contagens

GET  /api/v1/crm/clientes
  ?segmento=ativo|em_risco|inativo|vip&search=
  → lista paginada com último contato e KM estimado

POST /api/v1/crm/mensagem
  { clienteIds: string[], mensagem: string, tipo: 'texto'|'os_pdf' }
  → { jobId } — disparo em massa via BullMQ

GET  /api/v1/crm/interacoes
  ?clienteId=&de=&ate=
  → histórico de interações paginado

GET  /api/v1/crm/lembretes
  → configurações atuais de lembretes automáticos

PUT  /api/v1/crm/lembretes
  → atualizar configurações

POST /api/v1/os/:osId/enviar-whatsapp
  → envia PDF da OS via WhatsApp para o cliente
  → { jobId }

// Portal do cliente (público, auth por OTP)
POST /api/v1/portal/auth/solicitar-otp
  { telefone: string }

POST /api/v1/portal/auth/verificar-otp
  { telefone: string, otp: string }
  → { token: string } — JWT simples 24h

GET  /api/v1/portal/os
  → OS do cliente autenticado (token do portal)

GET  /api/v1/portal/os/:id
  → detalhes da OS

POST /api/v1/portal/os/:id/aprovar
  → aprova orçamento → transita OS para APROVADA
```

### Job de lembretes

```typescript
// jobs/crm-lembretes.job.ts
export const lembretesWorker = new Worker('crm-lembretes', async (job) => {
  const { tenantSchema } = job.data;
  const prisma = getPrismaClient(tenantSchema);
  const config = await prisma.configuracaoCrm.findFirst();

  if (!config) return;

  const hoje = new Date();

  // 1. Clientes com aniversário hoje
  if (config.lembreteAniversario) {
    const aniversariantes = await prisma.$queryRaw`
      SELECT c.id, c.nome, c.whatsapp
      FROM clientes c
      WHERE EXTRACT(MONTH FROM c.data_nascimento) = ${hoje.getMonth() + 1}
        AND EXTRACT(DAY FROM c.data_nascimento) = ${hoje.getDate()}
        AND c.deleted_at IS NULL AND c.ativo = true
    `;
    for (const cliente of aniversariantes as any[]) {
      await whatsappQueue.add('enviar', {
        tenantSchema,
        para: cliente.whatsapp,
        mensagem: config.mensagemAniversario.replace('{nome}', cliente.nome),
        clienteId: cliente.id,
      });
    }
  }

  // 2. Clientes inativos
  if (config.lembreteInatividade) {
    // ... lógica similar
  }
}, { connection: redis });

// Registrar cron diário às 9h
await new QueueScheduler('crm-lembretes', { connection: redis });
const lembretesQueue = new Queue('crm-lembretes', { connection: redis });
await lembretesQueue.add('verificar', {}, {
  repeat: { cron: '0 9 * * *' }
});
```

### Modelos adicionais no schema

```prisma
model InteracaoCrm {
  id          String   @id @default(uuid())
  clienteId   String   @map("cliente_id")
  tipo        TipoInteracao
  canal       String   // 'whatsapp', 'portal', 'email'
  mensagem    String
  status      StatusInteracao @default(ENVIADO)
  erro        String?
  osId        String?  @map("os_id")
  createdAt   DateTime @default(now()) @map("created_at")
  createdBy   String?  @map("created_by")

  cliente     Cliente  @relation(fields: [clienteId], references: [id])

  @@map("interacoes_crm")
}

enum TipoInteracao { LEMBRETE ORCAMENTO OS_ENTREGUE ANIVERSARIO MANUAL }
enum StatusInteracao { ENVIADO ENTREGUE LIDO ERRO }

model ConfiguracaoCrm {
  id                    String  @id @default(uuid())
  lembreteInatividade   Boolean @default(true) @map("lembrete_inatividade")
  diasInatividade       Int     @default(90) @map("dias_inatividade")
  lembreteAniversario   Boolean @default(true) @map("lembrete_aniversario")
  mensagemAniversario   String  @default("Feliz aniversário, {nome}!") @map("mensagem_aniversario")
  lembreteRevisao       Boolean @default(true) @map("lembrete_revisao")
  kmAntecedencia        Int     @default(500) @map("km_antecedencia")
  updatedAt             DateTime @updatedAt @map("updated_at")

  @@map("configuracoes_crm")
}

model PortalOtp {
  id        String   @id @default(uuid())
  telefone  String
  otp       String
  expiresAt DateTime @map("expires_at")
  usado     Boolean  @default(false)
  createdAt DateTime @default(now()) @map("created_at")

  @@map("portal_otps")
}
```

---

## ui.md — Interface

### Páginas internas

**`/crm`** — hub CRM com 4 cards de segmento (Ativos, Em Risco, Inativos, VIP)

**`/crm/clientes`** — DataGrid com filtro por segmento, KM estimado, último contato
- Ação em massa: selecionar N clientes → enviar mensagem

**`/crm/interacoes`** — histórico de todas as interações com filtros

**`/crm/configuracoes`** — toggles de lembretes automáticos + mensagens customizáveis

### Portal do cliente (rota pública)

**`/portal`** — login por telefone (OTP via WhatsApp)
**`/portal/os`** — lista de OS do cliente com status colorido
**`/portal/os/:id`** — detalhes + aprovação de orçamento + PDF para download

### Componentes

**`<SegmentoCard />`** — card clicável com contagem e cor por segmento
**`<EnviarMensagemDialog />`** — textarea + preview + confirmação de disparo em massa
**`<InteracaoTimeline />`** — timeline de comunicações por cliente
**`<OtpInput />`** — input de 6 dígitos para o portal
**`<PortalOsCard />`** — card de OS para o portal (sem dados financeiros internos)
**`<AprovarOrcamentoButton />`** — botão com confirmação no portal

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/11-crm/spec-completo.md

Dependências prontas: MOD-01, MOD-05 completos.

Tarefa: Implementar MOD-11 completo.
Ordem:
1. Adicionar InteracaoCrm, ConfiguracaoCrm, PortalOtp ao schema Prisma + migration
2. CrmService com segmentação e disparo de mensagens
3. WhatsappService (abstração sobre Evolution API ou Twilio)
4. Jobs BullMQ: crm-lembretes (cron diário) e whatsapp (worker de envio)
5. Rotas internas CRM
6. Rotas públicas do portal (sem tenantMiddleware — resolver via JWT do portal)
7. Frontend interno: hub CRM, DataGrid, configurações
8. Frontend portal: login OTP, lista OS, aprovação

Variáveis de ambiente:
WHATSAPP_PROVIDER=evolution|twilio
WHATSAPP_API_URL=...
WHATSAPP_API_KEY=...

Executar checklist GLOBAL_SKILL ao finalizar.
```