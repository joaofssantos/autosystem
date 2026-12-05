# MOD-03 — Estoque

> **Dependências:** Foundation, MOD-01 (Fornecedor)
> **Bloqueado por:** MOD-01
> **Bloqueia:** MOD-05 (OS precisa consultar e dar baixa no estoque)

---

## spec.md — Regras de Negócio

### Produto
- Categorias: PECA, FLUIDO, FILTRO, FERRAMENTA, CONSUMIVEL, OUTROS
- `codigo` interno é opcional mas único quando informado
- `partNumber` é o código do fabricante — usado para busca técnica (MOD-09)
- `estoqueMinimo` define o ponto de reposição — quando `estoque <= estoqueMinimo`, produto entra em alerta
- Preço de venda pode ser calculado automaticamente com margem: `precoVenda = precoCompra * (1 + margemPercent)`
- Não é possível deletar produto com movimentações registradas — apenas inativar
- Produto inativo não aparece nas listas de seleção de OS mas mantém histórico

### Movimentação
- Toda alteração de estoque passa por `MovimentacaoEstoque` — nunca alterar `estoque` diretamente
- ENTRADA: compra recebida, ajuste positivo
- SAIDA: uso em OS (automático ao fechar OS), ajuste negativo, perda
- O campo `estoque` no Produto é atualizado via trigger na camada de service (não banco)
- Movimentação não pode ser deletada — é registro de auditoria permanente
- Ao registrar SAIDA por OS (`osId` preenchido), verificar se há estoque suficiente → `BUSINESS_RULE` se não houver

### Ponto de Reposição
- Job diário (BullMQ, cron) verifica todos os produtos e gera alertas para os abaixo do mínimo
- Alerta visível no Dashboard e na listagem de estoque
- Geração de sugestão de pedido de compra automática (apenas sugestão, não cria PedidoCompra automaticamente)

### Pedido de Compra
- Rascunho → Enviado → Recebido (cada transição registra movimentação de ENTRADA)
- Ao marcar como Recebido, `quantidade` de cada item é somada ao estoque do produto
- Cancelar pedido não afeta estoque

---

## api.md — Rotas

```
GET    /api/v1/estoque/produtos              → lista paginada (filtro: categoria, alerta, search)
POST   /api/v1/estoque/produtos              → criar
GET    /api/v1/estoque/produtos/:id          → detalhes + movimentações recentes
PUT    /api/v1/estoque/produtos/:id          → atualizar
DELETE /api/v1/estoque/produtos/:id          → inativar (soft delete com verificação)
GET    /api/v1/estoque/produtos/alertas      → produtos abaixo do mínimo

GET    /api/v1/estoque/movimentacoes         → histórico paginado (filtro: produto, tipo, período)
POST   /api/v1/estoque/movimentacoes         → registrar movimentação manual

GET    /api/v1/estoque/pedidos               → lista pedidos de compra
POST   /api/v1/estoque/pedidos               → criar pedido
GET    /api/v1/estoque/pedidos/:id           → detalhes com itens
PUT    /api/v1/estoque/pedidos/:id           → atualizar (apenas RASCUNHO)
POST   /api/v1/estoque/pedidos/:id/enviar    → RASCUNHO → ENVIADO
POST   /api/v1/estoque/pedidos/:id/receber   → ENVIADO → RECEBIDO (gera movimentações)
POST   /api/v1/estoque/pedidos/:id/cancelar  → qualquer status → CANCELADO
```

### Zod Schemas

```typescript
// packages/shared/schemas/estoque.schema.ts
import { z } from 'zod';

export const ProdutoSchema = z.object({
  codigo: z.string().optional(),
  partNumber: z.string().optional(),
  nome: z.string().min(2).max(200),
  descricao: z.string().optional(),
  categoria: z.enum(['PECA','FLUIDO','FILTRO','FERRAMENTA','CONSUMIVEL','OUTROS']),
  unidade: z.string().default('UN'),
  precoCompra: z.number().min(0).default(0),
  precoVenda: z.number().min(0).default(0),
  estoqueMinimo: z.number().min(0).default(0),
  localizacao: z.string().optional(),
});

export const MovimentacaoSchema = z.object({
  produtoId: z.string().uuid(),
  tipo: z.enum(['ENTRADA','SAIDA','AJUSTE_POSITIVO','AJUSTE_NEGATIVO']),
  quantidade: z.number().positive(),
  custo: z.number().min(0).optional(),
  motivo: z.string().optional(),
});

export const PedidoCompraSchema = z.object({
  fornecedorId: z.string().uuid(),
  observacoes: z.string().optional(),
  itens: z.array(z.object({
    produtoId: z.string().uuid(),
    quantidade: z.number().positive(),
    precoUnitario: z.number().min(0),
  })).min(1),
});
```

### BUG-005 — Fluxo correto para dar entrada inicial de estoque

`ProdutoSchema` (usado tanto em `POST /api/v1/estoque/produtos` quanto em `PUT
/api/v1/estoque/produtos/:id`) **não tem campo `estoque`** — não é um esquecimento, é
intencional: todo produto é sempre criado com `estoque = 0`, e a única forma de alterar
esse valor é através de uma `MovimentacaoEstoque` (ver "Movimentação" acima).

Se o client enviar um campo `estoque` no corpo de `POST /api/v1/estoque/produtos` mesmo
assim, o Zod o descarta silenciosamente (chave desconhecida) e a API registra um `warn` no
log do servidor — o campo nunca chega ao banco e o produto é criado com `estoque = 0`,
independente do valor enviado.

**Requisição incorreta** (campo `estoque` é ignorado, produto nasce com `estoque = 0`):

```json
POST /api/v1/estoque/produtos
{
  "nome": "Pastilha de freio dianteira",
  "categoria": "PECA",
  "precoVenda": 90,
  "estoque": 10
}
```

**Fluxo correto — duas chamadas:**

```json
// 1) Criar o produto (sempre nasce com estoque = 0)
POST /api/v1/estoque/produtos
{
  "nome": "Pastilha de freio dianteira",
  "categoria": "PECA",
  "precoVenda": 90,
  "estoqueMinimo": 4
}
// → 200 { "data": { "id": "<produtoId>", "estoque": 0, ... } }

// 2) Dar entrada inicial via movimentação (fica registrada no histórico/auditoria)
POST /api/v1/estoque/movimentacoes
{
  "produtoId": "<produtoId>",
  "tipo": "ENTRADA",
  "quantidade": 10,
  "motivo": "Estoque inicial"
}
// → produto.estoque passa a 10, com MovimentacaoEstoque registrada
```

### Service — lógica de movimentação

```typescript
// modules/estoque/estoque.service.ts
export class EstoqueService {
  constructor(private prisma: PrismaClient) {}

  async registrarMovimentacao(data: MovimentacaoData, userId: string) {
    const produto = await this.prisma.produto.findUnique({
      where: { id: data.produtoId, deletedAt: null }
    });
    if (!produto) throw new NotFoundError('Produto não encontrado');

    if ((data.tipo === 'SAIDA' || data.tipo === 'AJUSTE_NEGATIVO')) {
      if (produto.estoque < data.quantidade) {
        throw new BusinessRuleError(
          `Estoque insuficiente. Disponível: ${produto.estoque} ${produto.unidade}`
        );
      }
    }

    const delta = ['ENTRADA','AJUSTE_POSITIVO'].includes(data.tipo)
      ? data.quantidade
      : -data.quantidade;

    // Transação: movimentação + atualização do saldo
    return this.prisma.$transaction([
      this.prisma.movimentacaoEstoque.create({
        data: { ...data, userId }
      }),
      this.prisma.produto.update({
        where: { id: data.produtoId },
        data: { estoque: { increment: delta } }
      }),
    ]);
  }

  async receberPedido(pedidoId: string, userId: string) {
    const pedido = await this.prisma.pedidoCompra.findUnique({
      where: { id: pedidoId },
      include: { itens: true }
    });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');
    if (pedido.status !== 'ENVIADO') {
      throw new BusinessRuleError('Apenas pedidos com status ENVIADO podem ser recebidos');
    }

    // Gerar uma movimentação de ENTRADA para cada item
    for (const item of pedido.itens) {
      await this.registrarMovimentacao({
        produtoId: item.produtoId,
        tipo: 'ENTRADA',
        quantidade: Number(item.quantidade),
        custo: Number(item.precoUnitario),
        motivo: `Recebimento pedido #${pedidoId}`,
        pedidoId,
      }, userId);
    }

    return this.prisma.pedidoCompra.update({
      where: { id: pedidoId },
      data: { status: 'RECEBIDO' }
    });
  }
}
```

---

## ui.md — Interface

### Páginas

**`/estoque`** — DataGrid de produtos com coluna de alerta visual (badge vermelho se abaixo do mínimo)
**`/estoque/produtos/novo`** — formulário de cadastro
**`/estoque/produtos/:id`** — detalhes + gráfico de movimentações dos últimos 30 dias
**`/estoque/movimentacoes`** — histórico com filtros de período, produto e tipo
**`/estoque/pedidos`** — lista de pedidos de compra com status
**`/estoque/pedidos/novo`** — formulário com seleção de fornecedor + itens dinâmicos

### Componentes

**`<EstoqueAlertaBadge />`** — ícone de alerta na linha do produto quando abaixo do mínimo
**`<MovimentacaoTimeline />`** — timeline vertical das últimas movimentações de um produto
**`<PedidoStatusStepper />`** — stepper horizontal: Rascunho → Enviado → Recebido
**`<ProdutoSearch />`** — autocomplete para busca de produto por nome, código ou partNumber
**`<EstoqueAtualChip />`** — chip colorido: verde (ok), amarelo (atenção), vermelho (crítico)

### Estados especiais

- Lista de produtos com filtro rápido "Apenas alertas" no topo
- Ao tentar criar movimentação de saída sem estoque: dialog de confirmação com estoque atual visível
- Pedido recebido: toast de sucesso listando quantos itens foram atualizados no estoque

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/03-estoque/spec-completo.md

Dependências prontas: MOD-01 (Fornecedor existe), schema Prisma com Produto,
MovimentacaoEstoque, ProdutoFornecedor, PedidoCompra, PedidoCompraItem já definido.

Tarefa: Implementar MOD-03 completo.
Ordem:
1. Verificar entidades no schema Prisma
2. Zod schemas em /packages/shared/schemas/estoque.schema.ts
3. EstoqueService com lógica de movimentação e transações
4. Job BullMQ de verificação diária de ponto de reposição
5. Rotas Fastify
6. Hooks React Query (useProdutos, useMovimentacoes, usePedidos)
7. Páginas e componentes MUI

Não implementar baixa automática por OS — isso será feito no MOD-05.
Executar checklist GLOBAL_SKILL ao finalizar.
```