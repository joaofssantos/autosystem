# MOD-08 — Relatórios

> **Dependências:** Foundation, MOD-01 ao MOD-07
> **Bloqueado por:** MOD-05 (OS é a fonte principal de dados)
> **Bloqueia:** Nenhum

---

## spec.md — Regras de Negócio

### Relatórios disponíveis

**Operacionais**
- Produtividade por técnico: OS concluídas, horas estimadas vs reais, receita gerada
- Tempo médio de conclusão por tipo de serviço
- Ocupação do pátio por período (% de uso por vaga)
- OS por status em um período

**Financeiros**
- Faturamento por período com breakdown peças vs mão de obra
- Ticket médio por período e por tipo de serviço
- Contas a receber (OS prontas não entregues + OS entregues não pagas — TBD fiscal)
- DRE simplificado (receita bruta, descontos, receita líquida)
- Margem por OS (receita - custo de peças)

**Estoque**
- Giro de peças por período (quantidade movimentada)
- Itens abaixo do ponto de reposição
- Custo médio de estoque por categoria
- Histórico de movimentações por produto

**CRM / Cliente**
- Clientes inativos há mais de X dias (configurável)
- Serviços mais frequentes por cliente
- Histórico completo por veículo (timeline de OS)
- Ranking de clientes por receita gerada

### Exportação
- Todos os relatórios exportáveis em PDF (via Puppeteer server-side) e CSV
- PDF usa template próprio com logo da oficina e período no header
- CSV com headers em português

### Filtros comuns
- Período: de/até (obrigatório)
- Técnico (opcional)
- Categoria de serviço (opcional)
- Cliente (opcional)

### Performance
- Relatórios pesados (DRE, giro de estoque) usam CTEs no Postgres
- Cache Redis de 5 minutos por combinação de filtros
- Relatórios não bloqueiam a API — geração de PDF via job BullMQ para relatórios grandes

---

## api.md — Rotas

```
GET /api/v1/relatorios/produtividade
  ?de=&ate=&funcionarioId=
  → roles: owner, manager, receptionist

GET /api/v1/relatorios/financeiro
  ?de=&ate=
  → roles: owner, manager

GET /api/v1/relatorios/dre
  ?de=&ate=
  → roles: owner, manager

GET /api/v1/relatorios/estoque
  ?de=&ate=&categoria=
  → roles: owner, manager

GET /api/v1/relatorios/clientes
  ?inativosDias=90&de=&ate=
  → roles: owner, manager, receptionist

GET /api/v1/relatorios/veiculo/:veiculoId
  → histórico completo do veículo (timeline de OS)
  → roles: owner, manager, receptionist, mechanic

POST /api/v1/relatorios/exportar
  { tipo, filtros, formato: 'pdf' | 'csv' }
  → { jobId } — assíncrono via BullMQ

GET /api/v1/relatorios/exportar/:jobId
  → { status: 'pending' | 'done', url? }
```

### Queries SQL principais

```sql
-- Produtividade por técnico
SELECT
  f.id,
  f.nome,
  COUNT(DISTINCT os.id)       AS total_os,
  SUM(i.total)                AS receita_total,
  SUM(CASE WHEN i.tipo = 'MAO_OBRA' THEN i.total ELSE 0 END) AS receita_mao_obra,
  COALESCE(SUM(c.valor), 0)   AS total_comissoes
FROM funcionarios f
LEFT JOIN os_itens i      ON i.funcionario_id = f.id
LEFT JOIN ordens_servico os ON os.id = i.ordem_servico_id
  AND os.status = 'ENTREGUE'
  AND os.entregue_em BETWEEN $1 AND $2
  AND os.deleted_at IS NULL
LEFT JOIN comissoes c     ON c.funcionario_id = f.id
  AND c.created_at BETWEEN $1 AND $2
WHERE f.deleted_at IS NULL
GROUP BY f.id, f.nome
ORDER BY receita_total DESC;

-- DRE simplificado
WITH receita AS (
  SELECT
    SUM(total_pecas)    AS bruto_pecas,
    SUM(total_mao_obra) AS bruto_mao_obra,
    SUM(total)          AS receita_liquida,
    SUM(desconto)       AS descontos_concedidos
  FROM ordens_servico
  WHERE status = 'ENTREGUE'
    AND entregue_em BETWEEN $1 AND $2
    AND deleted_at IS NULL
),
custo_pecas AS (
  SELECT SUM(m.custo * m.quantidade) AS custo_total
  FROM movimentacoes_estoque m
  WHERE m.tipo = 'SAIDA'
    AND m.os_id IS NOT NULL
    AND m.created_at BETWEEN $1 AND $2
)
SELECT
  r.bruto_pecas,
  r.bruto_mao_obra,
  r.receita_liquida,
  r.descontos_concedidos,
  cp.custo_total AS custo_mercadorias,
  (r.receita_liquida - cp.custo_total) AS lucro_bruto,
  ROUND(((r.receita_liquida - cp.custo_total) / NULLIF(r.receita_liquida, 0)) * 100, 2) AS margem_percent
FROM receita r, custo_pecas cp;

-- Giro de estoque
SELECT
  p.id,
  p.nome,
  p.categoria,
  p.estoque                              AS saldo_atual,
  COALESCE(SUM(m.quantidade), 0)         AS quantidade_movimentada,
  COUNT(m.id)                            AS num_movimentacoes,
  ROUND(COALESCE(SUM(m.quantidade), 0) /
    NULLIF(p.estoque, 0), 2)             AS indice_giro
FROM produtos p
LEFT JOIN movimentacoes_estoque m ON m.produto_id = p.id
  AND m.tipo = 'SAIDA'
  AND m.created_at BETWEEN $1 AND $2
WHERE p.deleted_at IS NULL AND p.ativo = true
GROUP BY p.id, p.nome, p.categoria, p.estoque
ORDER BY quantidade_movimentada DESC;
```

---

## ui.md — Interface

### Páginas

**`/relatorios`** — hub de relatórios com cards por categoria

**`/relatorios/produtividade`**
- Filtros: período + técnico
- Tabela: técnico, OS concluídas, receita gerada, comissões
- Gráfico: barras comparando técnicos

**`/relatorios/financeiro`**
- Filtros: período
- Cards: receita total, peças, mão de obra, ticket médio, descontos
- Gráfico: linha de receita por dia
- Tabela DRE simplificada

**`/relatorios/estoque`**
- Filtros: período + categoria
- Tabela: produto, saldo atual, giro, movimentações
- Lista de alertas de reposição

**`/relatorios/clientes`**
- Filtros: inativos há X dias, período
- Tabela: cliente, última visita, total OS, receita total
- Timeline de histórico por veículo (ao clicar)

### Componentes

**`<RelatorioLayout />`** — layout com filtros no topo, exportar PDF/CSV no canto
**`<ExportButton />`** — botão com polling do job de exportação + download automático
**`<DreTable />`** — tabela estruturada do DRE com linhas de subtotal
**`<HistoricoVeiculoTimeline />`** — timeline vertical de OS por veículo

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/08-relatorios/spec-completo.md

Dependências prontas: MOD-01 ao MOD-07 completos.

Tarefa: Implementar MOD-08 completo.
Ordem:
1. RelatoriosService com queries SQL (CTEs) para cada relatório
2. Job BullMQ para geração assíncrona de PDF/CSV
3. Rotas Fastify com cache Redis 5min
4. Hooks React Query no frontend
5. Páginas com filtros, tabelas e gráficos Recharts
6. ExportButton com polling de job

Não criar tabelas novas — módulo 100% read + jobs de exportação.
Executar checklist GLOBAL_SKILL ao finalizar.
```