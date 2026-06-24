# Fila de Tarefas — Autosystem

> Gerado em: 2026-06-23  
> Total: 38 tarefas  
> Metodologia: spec-driven — toda tarefa tem arquivo-fonte, critério de aceite e contexto de implementação.

---

## Estrutura

```
/specs/tasks
  README.md              ← Este arquivo (índice e fila de prioridades)
  01-bugs-api.md         ← BUG-001 a BUG-005 — falhas de contrato na API
  02-bugs-frontend.md    ← VIS-001 a VIS-005 — falhas visuais e de navegação
  03-frontend-modulos.md ← Frontends de módulos já implementados no backend
  04-infraestrutura.md   ← Resiliência, conexões, jobs, banco
  05-decisoes.md         ← Decisões arquiteturais pendentes que bloqueiam o roadmap
  06-qualidade.md        ← Testes, CI/CD, autenticação, observabilidade
```

---

## Fila de Execução Recomendada

### Sprint 1 — Estabilizar o que existe
1. [BUG-001] Prisma P2002 → 409 CONFLICT
2. [BUG-002] Transição de status OS → 422 vs 400
3. [BUG-004] Datas de relatórios aceitar YYYY-MM-DD
4. [VIS-001] Botão "Novo Cliente" ausente
5. [VIS-002] Navegação Veículos / Funcionários / Fornecedores
6. [INFRA-007] Seed de dados de desenvolvimento
7. [BUG-003] Contrato MAO_OBRA / tipoServicoId
8. [BUG-005] Estoque silencioso no create de produto

### Sprint 2 — Qualidade de UI
9. [VIS-003] `data-testid` em todos os componentes críticos
10. [VIS-004] Snackbar, ConfirmDialog, Skeleton, ErrorState
11. [VIS-005] Página 404
12. [QUAL-005] .env.example completo e documentado
13. [QUAL-006] Migração dev-token → Clerk real
14. [QUAL-001] Node.js v18 → v20+ LTS

### Sprint 3 — Frontend dos módulos avançados
15. [FE-001] Checklist e DVI
16. [FE-006] Geração de PDF da OS
17. [FE-007] Notificações in-app
18. [FE-004] Relatórios
19. [FE-005] Portal do cliente
20. [FE-008] Configurações da oficina

### Sprint 4 — Infraestrutura de produção
21. [INFRA-003] LRU cache Prisma
22. [INFRA-001] Health check + readiness probe
23. [INFRA-002] Structured logging com correlation ID
24. [INFRA-008] Índices de banco
25. [INFRA-004] Enforcement de limites de plano
26. [INFRA-005] Rate limit Diagnóstico IA por tenant

### Sprint 5 — Módulos avançados e decisões
27. [DEC-001] Definir tecnologia NF-e (MOD-12)
28. [DEC-002] Definir escopo MOD-13 Financeiro
29. [DEC-003] Definir provider WhatsApp
30. [FE-002] Frontend MOD-09 Pesquisa de Veículo
31. [FE-003] Frontend MOD-10 Diagnóstico IA
32. [FE-009] Frontend MOD-11 CRM
33. [QUAL-008] Atualizar modelo Claude

### Sprint 6 — Resiliência e onboarding real
34. [INFRA-006] provisionTenant assíncrono via BullMQ
35. [INFRA-009] Resolução dual de tenant
36. [QUAL-002] Testes de integração — máquina de estados OS
37. [QUAL-003] Testes de integração — provisionamento de tenant
38. [QUAL-004] CI/CD GitHub Actions

---

## Convenções neste diretório

- `DEVE` — critério obrigatório de aceite
- `PODE` — sugestão de implementação
- `NÃO DEVE` — restrição explícita
- `[CONCLUÍDO]` — marcar no subject quando finalizado
- `Arquivo:` — caminho do arquivo a modificar (quando conhecido)
