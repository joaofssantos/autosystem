# MOD-02 — Pátio

> **Dependências:** Foundation, MOD-01 (Funcionario, Veiculo)
> **Bloqueado por:** MOD-01
> **Bloqueia:** MOD-05 (OS precisa alocar vaga)

---

## spec.md — Regras de Negócio

### Vaga
- Toda vaga tem um `codigo` único (ex: "A1", "ELEV-2") e um `nome` descritivo
- Tipos disponíveis: ELEVADOR, BAIA_INTERNA, BAIA_EXTERNA, AREA_LAVAGEM, AREA_FUNILARIA, ESTACIONAMENTO
- Status é calculado a partir das alocações ativas — não é campo editável diretamente
- Vaga com status MANUTENCAO é setada manualmente pelo gestor e bloqueia novas alocações
- Não é possível deletar uma vaga com alocação ativa — retornar `BUSINESS_RULE`
- Vaga inativa não aparece na visão do pátio operacional

### Alocação
- Uma vaga só pode ter uma alocação ativa por vez
- Tentativa de alocar vaga ocupada retorna `BUSINESS_RULE` com mensagem clara
- Ao criar uma OS, a alocação de vaga é opcional (veículo pode estar no pátio sem vaga formal)
- Ao fechar/entregar uma OS, a alocação ativa é encerrada automaticamente (`fim = now(), ativa = false`)
- Um funcionário pode estar alocado em apenas uma vaga ativa por vez
- Histórico de alocações nunca é deletado (auditoria de uso do pátio)

### Visão do Pátio
- Deve refletir estado em tempo real (frontend faz polling a cada 30s)
- Cada vaga exibe: código, nome, tipo, status, veículo atual (placa + modelo), funcionário responsável, tempo na vaga
- Vagas livres destacadas em verde, ocupadas em vermelho/laranja, manutenção em cinza

---

## api.md — Rotas

```
GET    /api/v1/patio/vagas              → lista todas as vagas com status atual
POST   /api/v1/patio/vagas              → criar vaga
GET    /api/v1/patio/vagas/:id          → detalhes + histórico de alocações
PUT    /api/v1/patio/vagas/:id          → atualizar (nome, tipo, capacidade)
DELETE /api/v1/patio/vagas/:id          → soft delete (verificar alocação ativa)
POST   /api/v1/patio/vagas/:id/manutencao → toggle manutenção

GET    /api/v1/patio/status             → snapshot atual de todo o pátio (dashboard)
GET    /api/v1/patio/alocacoes          → histórico paginado de alocações
POST   /api/v1/patio/alocacoes          → criar alocação manual
PUT    /api/v1/patio/alocacoes/:id/encerrar → encerrar alocação ativa
```

### Zod Schemas

```typescript
// packages/shared/schemas/patio.schema.ts
import { z } from 'zod';

export const VagaSchema = z.object({
  codigo: z.string().min(1).max(10),
  nome: z.string().min(2).max(100),
  tipo: z.enum(['ELEVADOR','BAIA_INTERNA','BAIA_EXTERNA','AREA_LAVAGEM','AREA_FUNILARIA','ESTACIONAMENTO']),
  capacidade: z.number().int().min(1).default(1),
  observacoes: z.string().optional(),
});

export const AlocacaoSchema = z.object({
  vagaId: z.string().uuid(),
  ordemServicoId: z.string().uuid(),
  funcionarioId: z.string().uuid().optional(),
});

// Response enriquecida para visão do pátio
export const VagaStatusSchema = z.object({
  id: z.string(),
  codigo: z.string(),
  nome: z.string(),
  tipo: z.string(),
  status: z.enum(['LIVRE','OCUPADA','RESERVADA','MANUTENCAO']),
  alocacaoAtiva: z.object({
    id: z.string(),
    ordemServicoId: z.string(),
    numeroOs: z.string(),
    veiculo: z.object({ placa: z.string(), modelo: z.string(), marca: z.string() }),
    cliente: z.object({ nome: z.string() }),
    funcionario: z.object({ nome: z.string() }).nullable(),
    inicio: z.string(),
    tempoMinutos: z.number(),
  }).nullable(),
});
```

### Query de status do pátio (PostgreSQL)

```sql
-- Retorna snapshot completo com JOIN em alocações ativas
SELECT
  v.id,
  v.codigo,
  v.nome,
  v.tipo,
  v.status,
  a.id as alocacao_id,
  a.inicio,
  EXTRACT(EPOCH FROM (NOW() - a.inicio))/60 as tempo_minutos,
  os.numero as numero_os,
  ve.placa,
  ve.modelo,
  ve.marca,
  cl.nome as cliente_nome,
  f.nome as funcionario_nome
FROM vagas v
LEFT JOIN alocacoes a ON a.vaga_id = v.id AND a.ativa = true
LEFT JOIN ordens_servico os ON os.id = a.ordem_servico_id
LEFT JOIN veiculos ve ON ve.id = os.veiculo_id
LEFT JOIN clientes cl ON cl.id = os.cliente_id
LEFT JOIN funcionarios f ON f.id = a.funcionario_id
WHERE v.ativo = true
ORDER BY v.codigo;
```

---

## ui.md — Interface

### Páginas

**`/patio`** — Visão principal: grid visual das vagas (kanban por tipo ou grid livre)
**`/patio/vagas`** — DataGrid de gestão de vagas (CRUD)
**`/patio/historico`** — Histórico de alocações paginado com filtros

### Componentes

**`<PatioBoard />`** — grid responsivo de cards de vaga, polling 30s
**`<VagaCard />`** — card individual com status colorido:
  - LIVRE → fundo verde claro, ícone de carro vazio
  - OCUPADA → fundo laranja, placa + nome cliente + tempo
  - MANUTENCAO → fundo cinza, ícone de ferramenta
**`<AlocarVagaDialog />`** — dialog para alocar vaga manualmente (seleção de OS + funcionário)
**`<EncerrarAlocacaoDialog />`** — confirmação de encerramento

### Estados

- Polling ativo: indicador visual sutil no canto ("Atualizado há Xs")
- Vaga sendo alocada: loading state no card
- Erro de alocação: Snackbar com mensagem da regra de negócio violada

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/02-patio/spec-completo.md

Dependências prontas: MOD-01 (Cliente, Veiculo, Funcionario já existem no schema)

Tarefa: Implementar MOD-02 completo.
Ordem:
1. Verificar que Vaga e Alocacao já estão no schema Prisma (foundation/data-model.md)
2. Gerar Zod schemas em /packages/shared/schemas/patio.schema.ts
3. Implementar PatioService com query de status enriquecida
4. Implementar rotas Fastify
5. Implementar hooks React Query (usePatio, useVagas, useAlocar)
6. Implementar PatioBoard com polling + VagaCard + dialogs

Não implementar nada relacionado a OS além do JOIN de leitura para exibir dados na vaga.
Executar checklist GLOBAL_SKILL ao finalizar.
```