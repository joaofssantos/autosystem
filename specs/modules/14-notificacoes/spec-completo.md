
---
 
# MOD-14 — Notificações In-App
 
> **Dependências:** MOD-05, MOD-03, MOD-11
> **Implementar após estabilização dos módulos core**
 
---
 
## spec.md — Regras de Negócio
 
### Tipos de notificação
| Evento | Destinatário | Mensagem |
|---|---|---|
| OS ficou PRONTA | receptionist, owner, manager | "OS #0042 pronta para entrega — João Silva" |
| Estoque crítico | owner, manager | "Pastilha de freio abaixo do mínimo (2 un)" |
| Orçamento aprovado pelo cliente | receptionist, owner | "Cliente aprovou orçamento da OS #0038" |
| OS parada > 24h | owner, manager | "OS #0031 sem movimentação há 26h" |
| Nova OS criada | mechanic alocado | "Você foi alocado na OS #0043" |
 
### Entrega
- In-app: badge de contador no sino da topbar
- Lidas/não lidas por usuário
- Máximo de 100 notificações por usuário (as mais antigas são removidas)
- Tempo real via polling 30s (WebSocket é overkill para MVP)
### Modelo de dados
 
```prisma
model Notificacao {
  id        String   @id @default(uuid())
  usuarioId String   @map("usuario_id")
  tipo      String
  titulo    String
  mensagem  String
  lida      Boolean  @default(false)
  link      String?  // ex: /os/uuid-da-os
  createdAt DateTime @default(now()) @map("created_at")
  lidaEm    DateTime? @map("lida_em")
 
  @@map("notificacoes")
}
```
 
---
 
## api.md — Rotas
 
```
GET  /api/v1/notificacoes
  → últimas 50 do usuário autenticado (com badge count não lidas)
 
POST /api/v1/notificacoes/:id/ler
  → marcar como lida
 
POST /api/v1/notificacoes/ler-todas
  → marcar todas como lidas
```
 
---
 
## ui.md — Interface
 
**`<NotificacaoBadge />`** — ícone sino na Topbar com badge de count
**`<NotificacaoDrawer />`** — drawer lateral com lista de notificações
**`<NotificacaoItem />`** — linha: ícone por tipo, título, tempo relativo, link
 
Polling: `useNotificacoes()` com `refetchInterval: 30000`
 
---
 
## Instrução para o agente
 
```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/modules/14-notificacoes/spec-completo.md
 
Tarefa: Implementar MOD-14.
Ordem:
1. Adicionar model Notificacao ao schema + migration
2. NotificacaoService com criar(), listar(usuarioId), marcarLida()
3. Integrar criação de notificação nos eventos:
   - OsService.transitarStatus → PRONTA
   - EstoqueService.registrarMovimentacao → abaixo do mínimo
   - PortalService.aprovarOrcamento → orçamento aprovado
4. Rotas Fastify
5. useNotificacoes() com polling 30s
6. NotificacaoBadge na Topbar + NotificacaoDrawer
 
Não usar WebSocket — polling simples é suficiente para MVP.
Executar checklist GLOBAL_SKILL ao finalizar.
```