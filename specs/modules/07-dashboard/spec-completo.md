# MOD-07 — Dashboard

> **Dependências:** Foundation, MOD-01 ao MOD-06
> **Bloqueado por:** MOD-05 (mínimo necessário para dados reais)
> **Bloqueia:** Nenhum

---

## spec.md — Regras de Negócio

### Dois painéis distintos

**Dashboard Operacional** — tempo real, atualiza a cada 30s via polling
- Roles: owner, manager, receptionist, mechanic (view reduzida para mechanic)
- Sem cache — dados sempre frescos
- Foco: o que está acontecendo agora na oficina

**Dashboard Gerencial** — analítico, cache de 1 minuto no Redis
- Roles: owner, manager
- Foco: performance financeira e operacional do período selecionado
- Períodos: hoje, esta semana, este mês, personalizado (de/até)

### Mechanic — view reduzida
- Mecânico vê apenas suas próprias OS ativas e seu status no pátio
- Não tem acesso a dados financeiros

### Cálculo de variação percentual
```typescript
variacao = ((valorAtual - valorAnterior) / valorAnterior) * 100
// Período anterior = mesmo intervalo de tempo imediatamente anterior
// Ex: "este mês" compara com "mês passado"
```

### Alertas
- Estoque crítico: produto com `estoque <= estoqueMinimo`
- OS parada: OS em EM_EXECUCAO ou AGUARDANDO_PECA há mais de 24h sem atualização
- Vaga ocupada há mais de 72h: alerta de veículo esquecido no pátio

---

## api.md — Rotas

```
GET /api/v1/dashboard/operacional
  → snapshot em tempo real (sem query params)
  → roles: owner, manager, receptionist, mechanic

GET /api/v1/dashboard/gerencial?periodo=hoje|semana|mes|personalizado&de=&ate=
  → KPIs financeiros e operacionais do período
  → roles: owner, manager

GET /api/v1/dashboard/alertas
  → lista de alertas ativos (estoque crítico, OS parada, vaga longa)
  → roles: owner, manager, receptionist
```

### Response — Operacional

```typescript
{
  patio: {
    totalVagas: number,
    ocupadas: number,
    livres: number,
    reservadas: number,
    manutencao: number,
    vagas: {
      id: string, codigo: string, nome: string, tipo: string, status: string,
      veiculo?: { placa: string, modelo: string },
      cliente?: { nome: string },
      funcionario?: { nome: string },
      tempoMinutos?: number,
      alertaLonga?: boolean  // true se > 72h
    }[]
  },
  os: {
    abertas: number,
    emExecucao: number,
    aguardandoPeca: number,
    prontas: number,
    totalAtivas: number,
    osParadas: { id: string, numero: string, veiculo: string, horasParada: number }[]
  },
  estoque: {
    itensCriticos: number,
    produtos: { id: string, nome: string, estoque: number, estoqueMinimo: number }[]
  },
  tecnicos: {
    total: number,
    emServico: number,
    lista: { id: string, nome: string, osAtiva?: string, status: string }[]
  }
}
```

### Response — Gerencial

```typescript
{
  periodo: { de: string, ate: string, label: string },
  faturamento: {
    total: number, pecas: number, maoObra: number,
    variacaoPercent: number
  },
  ticketMedio: { valor: number, variacaoPercent: number },
  totalOs: {
    concluidas: number, canceladas: number, abertas: number,
    variacaoPercent: number
  },
  receitaPorDia: { data: string, pecas: number, maoObra: number, total: number }[],
  topServicos: { nome: string, categoria: string, quantidade: number, receita: number }[],
  porTecnico: { nome: string, osCount: number, receita: number, horasTrabalhadas: number }[],
  osConcluidasPorStatus: { status: string, count: number }[]
}
```

### Queries SQL otimizadas (usar CTEs)

```sql
-- Receita por dia (para gráfico de linha)
WITH dias AS (
  SELECT generate_series($1::date, $2::date, '1 day'::interval)::date AS dia
)
SELECT
  d.dia,
  COALESCE(SUM(CASE WHEN i.tipo = 'PECA' THEN i.total ELSE 0 END), 0) AS pecas,
  COALESCE(SUM(CASE WHEN i.tipo = 'MAO_OBRA' THEN i.total ELSE 0 END), 0) AS mao_obra,
  COALESCE(SUM(i.total), 0) AS total
FROM dias d
LEFT JOIN ordens_servico os ON os.entregue_em::date = d.dia
  AND os.status = 'ENTREGUE' AND os.deleted_at IS NULL
LEFT JOIN os_itens i ON i.ordem_servico_id = os.id
GROUP BY d.dia
ORDER BY d.dia;

-- Top serviços do período
SELECT
  ts.nome,
  ts.categoria,
  COUNT(i.id) AS quantidade,
  SUM(i.total) AS receita
FROM os_itens i
JOIN tipos_servico ts ON ts.id = i.tipo_servico_id
JOIN ordens_servico os ON os.id = i.ordem_servico_id
WHERE os.status = 'ENTREGUE'
  AND os.entregue_em BETWEEN $1 AND $2
  AND os.deleted_at IS NULL
  AND i.tipo = 'MAO_OBRA'
GROUP BY ts.id, ts.nome, ts.categoria
ORDER BY receita DESC
LIMIT 10;
```

---

## ui.md — Interface

### Layout

Página com tabs ou toggle no topo: **Operacional** | **Gerencial**

### Dashboard Operacional

```
[ Pátio Visual — PatioBoard compacto ]
[ OS Ativas: 12 | Em execução: 7 | Aguard. peça: 2 | Prontas: 3 ]
[ Alertas: 2 críticos de estoque | 1 OS parada ]
[ Técnicos: 5 em serviço / 8 total ]
```

- `<PatioBoard />` em versão compacta (reaproveitado do MOD-02)
- Cards de KPI com ícone + número + label
- Lista de alertas com ícone de severidade e link para o item
- Indicador de última atualização + spinner de polling

### Dashboard Gerencial

```
[ Seletor de período: Hoje | Semana | Mês | Personalizado ]
[ Faturamento Total R$ XX.XXX | ↑ 12% vs período anterior ]
[ Ticket Médio R$ XXX | Total OS: XX | Canceladas: X ]

[ Gráfico: Receita por Dia (linha — peças + mão de obra empilhados) ]

[ Top Serviços — tabela rankeada ]
[ Por Técnico — barras horizontais: OS count + receita ]
```

### Componentes

**`<KpiCard />`** — valor principal, label, ícone MUI, variação percentual (verde/vermelho)
**`<ReceitaLineChart />`** — Recharts LineChart com duas linhas (peças, mão de obra) + tooltip
**`<TopServicosTable />`** — tabela compacta com ranking e barra de progresso proporcional
**`<TecnicoBarChart />`** — Recharts BarChart horizontal por técnico
**`<AlertaList />`** — lista com ícone de severidade, descrição e link de ação
**`<PeriodoSelector />`** — botões + DatePicker para período personalizado

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/07-dashboard/spec-completo.md

Dependências prontas: MOD-01 ao MOD-06 completos.

Tarefa: Implementar MOD-07 completo.
Ordem:
1. Implementar queries SQL otimizadas (CTEs) para KPIs gerenciais
2. DashboardService com métodos operacional(), gerencial(), alertas()
3. Cache Redis de 1 minuto nos endpoints gerenciais
4. Rotas Fastify com verificação de role (requirePermission)
5. Hooks React Query com polling 30s para operacional, staleTime 60s para gerencial
6. Componentes Recharts (ReceitaLineChart, TecnicoBarChart)
7. Layout de duas tabs (Operacional / Gerencial)

Não criar tabelas novas — este módulo é 100% read.
Reutilizar PatioBoard do MOD-02 em versão compacta.
Executar checklist GLOBAL_SKILL ao finalizar.
```