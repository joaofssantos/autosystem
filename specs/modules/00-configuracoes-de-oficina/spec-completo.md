
---
 
# MOD-00 — Configurações da Oficina
 
> **Deve ser implementado logo após o Foundation (Sessão 1)**
> **Dependências:** Foundation apenas
> **Bloqueia:** MOD-11 (WhatsApp token), MOD-12 (dados fiscais)
 
---
 
## spec.md — Regras de Negócio
 
### Dados da Oficina
- Nome, CNPJ, IE, IM, endereço, telefone, email, site
- Logo: upload para R2, URL salva na Configuracao
- Texto de garantia padrão (exibido nas OS)
- Valor hora padrão de mão de obra (fallback quando Funcionario não tem valorHora)
### Integrações
- Token WhatsApp (Evolution API ou Twilio)
- Chave API de consulta de placa
- Configurações de e-mail (SMTP ou SendGrid)
### Configurações Operacionais
- Número inicial de OS (para quem já tem histórico)
- Template padrão de mensagem de orçamento
- Template padrão de mensagem de OS entregue
- Dias de garantia padrão
### Regras
- Existe sempre exatamente 1 registro de Configuracao por tenant
- Criado automaticamente no seed do tenant
- Apenas roles OWNER e MANAGER podem editar
---
 
## api.md — Rotas
 
```
GET /api/v1/configuracoes
  → retorna configuração atual do tenant
  → roles: owner, manager
 
PUT /api/v1/configuracoes
  → atualiza configuração
  → roles: owner, manager
 
POST /api/v1/configuracoes/logo
  → { presignedUrl, fileUrl } para upload de logo
  → roles: owner
 
GET /api/v1/configuracoes/integrações/testar-whatsapp
  → testa conexão com WhatsApp configurado
  → roles: owner, manager
```
 
### Schema Prisma (complementar ao existente)
 
```prisma
// Expandir o model Configuracao existente no schema
model Configuracao {
  id                   String   @id @default(uuid())
  nomeOficina          String   @map("nome_oficina")
  cnpj                 String?
  ie                   String?  // Inscrição Estadual
  im                   String?  // Inscrição Municipal
  telefone             String?
  email                String?
  site                 String?
  endereco             Json?
  logoUrl              String?  @map("logo_url")
  textoGarantia        String?  @default("Garantia de 90 dias para peças e serviços") @map("texto_garantia")
  valorHoraPadrao      Decimal? @map("valor_hora_padrao")
  osNumeroInicial      Int      @default(1) @map("os_numero_inicial")
  diasGarantia         Int      @default(90) @map("dias_garantia")
  // Integrações
  whatsappProvider     String?  @map("whatsapp_provider") // evolution | twilio
  whatsappApiUrl       String?  @map("whatsapp_api_url")
  whatsappApiKey       String?  @map("whatsapp_api_key")
  whatsappNumero       String?  @map("whatsapp_numero")
  placaApiUrl          String?  @map("placa_api_url")
  placaApiKey          String?  @map("placa_api_key")
  // Templates de mensagem
  msgOrcamento         String?  @map("msg_orcamento")
  msgOsEntregue        String?  @map("msg_os_entregue")
  msgLembreteRevisao   String?  @map("msg_lembrete_revisao")
  updatedAt            DateTime @updatedAt @map("updated_at")
  updatedBy            String?  @map("updated_by")
 
  @@map("configuracoes")
}
```
 
---
 
## ui.md — Interface
 
### Página
 
**`/configuracoes`** — página em abas:
 
**Aba: Dados da Oficina**
- Upload de logo (preview imediato)
- Nome, CNPJ, IE, IM
- Endereço completo
- Contatos (telefone, email, site)
**Aba: Operacional**
- Valor hora padrão de mão de obra
- Texto de garantia (textarea)
- Dias de garantia
- Número inicial de OS
**Aba: Integrações**
- WhatsApp: provider (toggle Evolution/Twilio), API URL, API Key, número
- Botão "Testar conexão WhatsApp"
- Placa API: URL + Key
- Status de cada integração (ícone verde/vermelho)
**Aba: Mensagens**
- Templates editáveis com variáveis destacadas:
  `{cliente_nome}`, `{veiculo_placa}`, `{os_numero}`, `{link_portal}`
### Componentes
 
**`<LogoUploader />`** — drag-and-drop com preview circular
**`<IntegracaoStatus />`** — badge verde (conectado) / vermelho (erro) / cinza (não configurado)
**`<TemplateEditor />`** — textarea com highlight de variáveis `{variavel}`
 
---
 
## Instrução para o agente
 
```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/00-configuracoes/spec-completo.md
 
Implementar logo após a Sessão 1 (Foundation).
 
Tarefa: Implementar MOD-00 completo (backend + frontend juntos — módulo pequeno).
Ordem:
1. Expandir model Configuracao no schema Prisma + migration
2. Atualizar seed para criar Configuracao padrão no novo tenant
3. ConfiguracaoService (get + update + upload logo + testar whatsapp)
4. Rotas Fastify
5. Hook useConfiguracao()
6. Página /configuracoes com 4 abas
 
Executar checklist GLOBAL_SKILL ao finalizar.
```
 
---