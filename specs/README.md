# README — Como Usar Este Repositório de Specs

## Estrutura

```
/specs
  MASTER_SPEC.md              ← Visão geral, stack, decisões (leia sempre primeiro)
  README.md                   ← Este arquivo

  /foundation                 ← Base do sistema — implementar antes de qualquer módulo
    multitenancy.md           ← Padrão de schema por tenant + provisioning
    auth-rbac.md              ← Clerk, roles, matriz de permissões, middleware
    api-conventions.md        ← Request/response, erros, paginação, Zod
    data-model.md             ← Schema Prisma completo do tenant

  /modules                    ← Um diretório por módulo, na ordem de implementação
    /01-core-cadastros
      spec-completo.md        ← Regras de negócio + API + UI + dados de seed
    /02-patio/
    /03-estoque/
    /04-servicos/
    /05-os/
    /06-checklist/
    /07-dashboard/
    /08-relatorios/
    /09-pesquisa-veiculo/
    /10-diagnostico-ia/
    /11-crm/
    /12-fiscal/               ← TBD
    /13-financeiro/           ← TBD

  /skills                     ← Skills para consumo pelo agente (Claude Code / Codex)
    GLOBAL_SKILL.md           ← Skill raiz — regras que nunca violam
    MODULE_SKILL.md           ← Template + stubs de todos os módulos
```

---

## Fluxo de trabalho com agente

### Iniciando uma nova sessão de implementação

Cole isso no início de cada sessão com o agente:

```
Você é um engenheiro sênior implementando um sistema SaaS de gestão de oficina mecânica.

Antes de escrever qualquer código, leia obrigatoriamente:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/multitenancy.md
4. /specs/foundation/auth-rbac.md
5. /specs/foundation/api-conventions.md
6. /specs/foundation/data-model.md

Em seguida, leia o spec do módulo que iremos implementar:
7. /specs/modules/[XX-nome-modulo]/spec-completo.md

Confirme que leu todos os arquivos e liste as 3 principais regras da GLOBAL_SKILL 
antes de começar qualquer implementação.
```

### Implementando um módulo

Após a leitura, defina a tarefa de forma atômica:

```
Tarefa desta sessão: Implementar apenas o endpoint POST /api/v1/clientes
com validação Zod, service e rota Fastify. Não implementar frontend ainda.
Ao finalizar, execute o checklist da GLOBAL_SKILL.
```

**Sessões atômicas = menos erros, menos tokens desperdiçados.**

### Quando atualizar as specs

- Sempre que uma decisão arquitetural mudar → atualizar `MASTER_SPEC.md` seção "Decisões Registradas"
- Quando um módulo for concluído → marcar como `[IMPLEMENTADO]` no stub do MODULE_SKILL
- Quando uma regra de negócio for descoberta em produção → adicionar ao `spec.md` do módulo correspondente

---

## Ordem de implementação recomendada

```
Semana 1-2:   Foundation (auth, multitenancy, estrutura de projeto)
Semana 2-3:   MOD-01 Core Cadastros
Semana 3-4:   MOD-02 Pátio + MOD-03 Estoque (paralelos)
Semana 4-5:   MOD-04 Serviços + início MOD-05 OS
Semana 5-7:   MOD-05 OS (complexo — maior módulo)
Semana 7-8:   MOD-06 Checklist/DVI
Semana 8-9:   MOD-07 Dashboard + MOD-08 Relatórios
Semana 9-10:  MOD-09 Pesquisa Veículo
Semana 10-12: MOD-10 Diagnóstico IA
Semana 12+:   MOD-11 CRM, MOD-12 Fiscal, MOD-13 Financeiro
```

---

## Convenções de nomenclatura nos specs

- `DEVE` — obrigatório, o agente não pode ignorar
- `PODE` — opcional, decisão do agente se fizer sentido
- `NÃO DEVE` — proibido neste contexto
- `TBD` — a definir, não implementar ainda
- `[IMPLEMENTADO]` — módulo concluído, pode referenciar sem reler o spec completo

---

## Adicionando um novo módulo

1. Criar `/specs/modules/[XX-nome]/spec-completo.md` usando o template abaixo
2. Adicionar stub em `MODULE_SKILL.md`
3. Atualizar ordem de dependências no `MASTER_SPEC.md` se necessário

### Template de spec-completo.md

```markdown
# MOD-XX — Nome do Módulo

> **Dependências:** [listar módulos que precisa]
> **Bloqueado por:** [módulo que precisa estar pronto antes]
> **Bloqueia:** [módulos que dependem deste]

## spec.md — Regras de Negócio
[Descrever as regras, validações, edge cases]

## api.md — Rotas
[Listar endpoints, Zod schemas]

## ui.md — Interface
[Listar páginas, componentes, estados]

## data.md — Seed / Dados iniciais
[Se houver dados padrão para novos tenants]

## Instrução para o agente
[Copiar o template de instrução e preencher]
```

---

---
