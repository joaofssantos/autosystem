# skills/SKILL_DASHBOARD.md

## Contexto
Implementação do MOD-07 — Dashboard Operacional e Gerencial.

## Leitura obrigatória
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/07-dashboard/spec-completo.md

## Dependências já implementadas
MOD-01 (cadastros), MOD-02 (pátio), MOD-03 (estoque), MOD-04 (serviços), MOD-05 (OS), MOD-06 (checklist)

## Não há novas tabelas neste módulo
O dashboard é 100% read — usa queries agregadas nas tabelas existentes.
Não criar nenhuma nova tabela ou migration.

## Foco
Endpoints de agregação + componentes Recharts no frontend.

## Restrições
- Todas as queries devem ter índice ou ser eficientes (usar CTEs no Postgres)
- Dados do dashboard gerencial só para roles: owner, manager
- Dados do dashboard operacional para: owner, manager, receptionist, mechanic (view limitada)
- Cache de 1 minuto no Redis para KPIs financeiros pesados

## KPIs — Dashboard Operacional (tempo real, sem cache)
```typescript
// GET /api/v1/dashboard/operacional
{
  patioStatus: {
    totalVagas: number,
    ocupadas: number,
    livres: number,
    reservadas: number,
    vagas: VagaComOs[]  // estado atual de cada vaga
  },
  osAtivas: {
    total: number,
    abertas: number,
    emExecucao: number,
    aguardandoPeca: number,
    prontas: number,     // prontas para entrega
  },
  alertasEstoque: {
    itensCriticos: number,  // abaixo do estoque mínimo
    produtos: ProdutoAlerta[]
  },
  tecnicosAtivos: {
    total: number,
    emServico: number,
    tecnicos: FuncionarioStatus[]
  }
}
```

## KPIs — Dashboard Gerencial (cache 1min)
```typescript
// GET /api/v1/dashboard/gerencial?periodo=hoje|semana|mes|personalizado&de=&ate=
{
  faturamento: {
    total: number,
    pecas: number,
    maoObra: number,
    variacaoPercentual: number  // vs período anterior
  },
  ticketMedio: number,
  totalOs: {
    abertas: number,
    concluidas: number,
    canceladas: number
  },
  topServicos: { nome: string, quantidade: number, receita: number }[],
  receitaPorDia: { data: string, valor: number }[],  // para gráfico de linha
  osConcluidasPorTecnico: { nome: string, quantidade: number, receita: number }[]
}
```

## Componentes Frontend
- `<DashboardOperacional />` — grid de cards em tempo real (polling 30s via React Query)
- `<PatioVisual />` — kanban visual das vagas com status colorido
- `<DashboardGerencial />` — KPIs financeiros + gráficos Recharts
- `<KpiCard />` — card reutilizável (valor, label, variação percentual, ícone)
- `<OsStatusBadge />` — badge colorido por status da OS

---
