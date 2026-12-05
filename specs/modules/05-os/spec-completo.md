# MOD-05 — Ordem de Serviço

> **Dependências:** Foundation, MOD-01, MOD-02, MOD-03, MOD-04
> **Bloqueado por:** MOD-01, MOD-02, MOD-03, MOD-04
> **Bloqueia:** MOD-06, MOD-07, MOD-08, MOD-10, MOD-11

---

## spec.md — Regras de Negócio

### Criação de OS
- Número da OS é gerado sequencialmente pelo sistema: OS-0001, OS-0002...
- Formato: `OS-${String(seq).padStart(4, '0')}` — armazenar contador em tabela `sequencias`
- KM de entrada é obrigatório ao abrir OS
- Cliente e Veículo são obrigatórios
- OS inicia com status ABERTA automaticamente
- Ao criar OS, opcionalmente já alocar vaga (chama MOD-02)

### Status Machine
```
ABERTA
  → AGUARDANDO_APROVACAO  (ao enviar orçamento ao cliente)
  → APROVADA              (cliente aprovou orçamento — manual ou portal)
  → EM_EXECUCAO           (mecânico iniciou serviço)
  → AGUARDANDO_PECA       (falta peça — pode voltar para EM_EXECUCAO)
  → PRONTA                (serviços concluídos, aguardando retirada)
  → ENTREGUE              (veículo entregue — fecha OS, libera vaga, atualiza KM)
  → CANCELADA             (qualquer status exceto ENTREGUE)
```
- Transições inválidas devem retornar `BUSINESS_RULE`
- Ao transitar para ENTREGUE: liberar alocação de vaga, atualizar `Veiculo.km`, baixar estoque de todas as peças da OS, calcular e registrar comissões dos técnicos
- Ao cancelar: liberar alocação de vaga, NÃO baixar estoque, NÃO registrar comissão

### Grupos e Itens
- OS pode ter N grupos (ex: "FREIOS ABS", "EMBREAGEM", "RODAGEM") — espelhando OS de referência
- Cada grupo tem N itens (PECA ou MAO_OBRA)
- Item sem grupo é permitido (grupo padrão implícito)
- Preço é sempre snapshot no momento da adição — nunca referência ao preço atual
- `fornecidoPeloCliente = true`: item entra na OS para registro mas não gera cobrança nem baixa de estoque
- Desconto pode ser aplicado por item ou na OS inteira
- Totais calculados sempre na camada de service (nunca confiar no frontend)

### Cálculo de Totais
```typescript
// Por item
item.total = item.precoUnitario * item.quantidade * (1 - item.desconto)

// Por grupo
grupo.subtotal = sum(itens do grupo)

// Por OS
os.totalPecas   = sum(itens PECA não fornecidos pelo cliente)
os.totalMaoObra = sum(itens MAO_OBRA)
os.total        = (totalPecas + totalMaoObra) * (1 - os.desconto)
```

### Comissão
- Ao entregar OS, calcular comissão por funcionário:
  - PERCENTUAL: `comissao = sum(item.total onde funcionarioId = x) * funcionario.percentualComissao`
  - VALOR_FIXO: `comissao = funcionario.percentualComissao` (valor fixo por OS)
- Registrar em tabela `comissoes` (criar neste módulo)

### PDF da OS
- Gerado client-side com `@react-pdf/renderer`
- Layout espelha OS de referência: header com dados da oficina, dados do cliente/veículo, grupos com itens, subtotais por grupo, total geral, observações, garantia
- Contrato de prestação de serviço: template editável gerado junto ou separado

---

## api.md — Rotas

```
GET    /api/v1/os                        → lista paginada (filtro: status, cliente, veiculo, período)
POST   /api/v1/os                        → criar OS
GET    /api/v1/os/:id                    → detalhes completos (com grupos, itens, checklist, alocação)
PUT    /api/v1/os/:id                    → atualizar dados gerais (km, descrição, observações)
DELETE /api/v1/os/:id                    → soft delete (apenas ABERTA ou CANCELADA)

POST   /api/v1/os/:id/grupos             → adicionar grupo
PUT    /api/v1/os/:id/grupos/:grupoId    → renomear grupo / reordenar
DELETE /api/v1/os/:id/grupos/:grupoId    → remover grupo (e seus itens)

POST   /api/v1/os/:id/itens              → adicionar item (peca ou mao_obra)
PUT    /api/v1/os/:id/itens/:itemId      → atualizar item
DELETE /api/v1/os/:id/itens/:itemId      → remover item

POST   /api/v1/os/:id/status             → transitar status { novoStatus, motivo? }
POST   /api/v1/os/:id/alocar-vaga        → { vagaId, funcionarioId? }
POST   /api/v1/os/:id/pdf                → gera token de download do PDF

GET    /api/v1/os/numero/:numero         → busca por número da OS (ex: OS-0042)
```

### Zod Schemas

```typescript
// packages/shared/schemas/os.schema.ts
import { z } from 'zod';

export const CriarOsSchema = z.object({
  clienteId: z.string().uuid(),
  veiculoId: z.string().uuid(),
  kmEntrada: z.number().int().min(0),
  descricaoCliente: z.string().max(1000).optional(),
  observacoes: z.string().optional(),
  previsaoEntrega: z.string().datetime().optional(),
  vagaId: z.string().uuid().optional(),
  funcionarioId: z.string().uuid().optional(),
});

export const AdicionarItemSchema = z.object({
  grupoId: z.string().uuid().optional(),
  tipo: z.enum(['PECA', 'MAO_OBRA']),
  produtoId: z.string().uuid().optional(),
  tipoServicoId: z.string().uuid().optional(),
  funcionarioId: z.string().uuid().optional(),
  descricao: z.string().min(1),
  quantidade: z.number().positive().default(1),
  precoUnitario: z.number().min(0),
  desconto: z.number().min(0).max(1).default(0),
  fornecidoPeloCliente: z.boolean().default(false),
  observacoes: z.string().optional(),
}).refine(
  // Apenas PECA é validada no schema (produtoId). A exigência de tipoServicoId para
  // MAO_OBRA é validada em OsService.adicionarItem() como regra de negócio (422
  // BUSINESS_RULE com mensagem acionável) — ver "BUG-003" abaixo — e não aqui no Zod
  // (400 VALIDATION_ERROR), para manter a mensagem de erro específica e orientada à ação.
  d => d.tipo === 'PECA' ? !!d.produtoId : true,
  { message: 'PECA requer produtoId' }
);

export const TransitarStatusSchema = z.object({
  // Aceita qualquer status válido do enum — a transição permitida é validada em
  // OsService.transitarStatus(), não aqui (ver nota abaixo).
  novoStatus: z.enum([
    'ABERTA','AGUARDANDO_APROVACAO','APROVADA','EM_EXECUCAO',
    'AGUARDANDO_PECA','PRONTA','ENTREGUE','CANCELADA'
  ]),
  motivo: z.string().optional(),
  kmSaida: z.number().int().min(0).optional(), // obrigatório ao ENTREGAR
});
```

> **Nota (Sprint 1):** `TransitarStatusSchema.novoStatus` aceita **qualquer** valor válido de
> `StatusOs` (não um subconjunto fixo) — a validação de qual transição é permitida a partir do
> status atual acontece em `OsService.transitarStatus()` (ver seção "Service — transição de
> status" abaixo), não no schema Zod. Isso garante que uma transição proibida retorne
> `422 BUSINESS_RULE` (regra de negócio) em vez de `400 VALIDATION_ERROR` (erro de formato).

### BUG-003 — Decisão: `tipoServicoId` obrigatório para itens MAO_OBRA

**Decisão:** Opção B — **manter `tipoServicoId` obrigatório** para itens do tipo `MAO_OBRA`.

**Justificativa:**
- Garante rastreabilidade do serviço executado no histórico da OS (relatórios de produtividade,
  cálculo de comissão por tipo de serviço e o tempário do MOD-05 dependem de um `TipoServico`
  válido vinculado ao item).
- Itens de mão de obra "avulsos" sem tipo cadastrado dificultam auditoria e reaproveitamento de
  tempário entre OS.
- O custo de cadastrar um `TipoServico` é baixo (`POST /api/v1/servicos`) e é um cadastro que a
  oficina normalmente já mantém para orçamentos.

**O que muda:** a mensagem de erro de `OsService.adicionarItem()` deixa de ser o genérico
`"MAO_OBRA requer tipoServicoId"` e passa a ser acionável:

```
"Item do tipo MAO_OBRA requer tipoServicoId. Consulte GET /api/v1/servicos para listar os tipos
de serviço cadastrados, ou cadastre um novo tipo em POST /api/v1/servicos antes de adicionar
este item."
```

Esse erro é lançado como `BusinessRuleError` e retorna `422 BUSINESS_RULE` (não `400`, pois não é
um problema de formato do payload — é uma regra de negócio: item de mão de obra precisa de um
serviço associado).

**Exemplo de request correto** (`POST /api/v1/os/:id/itens`):

```json
{
  "tipo": "MAO_OBRA",
  "tipoServicoId": "b6e2f9b0-6a34-4c1a-9a11-1f9a6e6a2b10",
  "funcionarioId": "1c1c9a0a-1111-4a2a-9a11-1f9a6e6a2b10",
  "descricao": "Troca de pastilhas de freio (dianteira)",
  "quantidade": 1,
  "precoUnitario": 120.0
}
```

**Exemplo de request que falha** (sem `tipoServicoId`) → `422 BUSINESS_RULE`:

```json
{
  "tipo": "MAO_OBRA",
  "descricao": "Troca de pastilhas de freio (dianteira)",
  "quantidade": 1,
  "precoUnitario": 120.0
}
```

```json
{
  "error": {
    "code": "BUSINESS_RULE",
    "message": "Item do tipo MAO_OBRA requer tipoServicoId. Consulte GET /api/v1/servicos para listar os tipos de serviço cadastrados, ou cadastre um novo tipo em POST /api/v1/servicos antes de adicionar este item."
  }
}
```

### Service — transição de status

```typescript
export class OsService {
  constructor(private prisma: PrismaClient) {}

  async transitarStatus(osId: string, data: TransitarStatusData, userId: string) {
    const os = await this.prisma.ordemServico.findUnique({
      where: { id: osId, deletedAt: null },
      include: { itens: true, alocacoes: { where: { ativa: true } } }
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    this.validarTransicao(os.status, data.novoStatus);

    if (data.novoStatus === 'ENTREGUE') {
      if (!data.kmSaida) throw new BusinessRuleError('KM de saída obrigatório ao entregar');
      await this.executarEntrega(os, data.kmSaida, userId);
    }

    if (data.novoStatus === 'CANCELADA') {
      await this.executarCancelamento(os, userId);
    }

    return this.prisma.ordemServico.update({
      where: { id: osId },
      data: {
        status: data.novoStatus,
        kmSaida: data.kmSaida,
        entregueEm: data.novoStatus === 'ENTREGUE' ? new Date() : undefined,
        updatedBy: userId,
      }
    });
  }

  private validarTransicao(atual: StatusOs, novo: StatusOs) {
    const transicoes: Record<StatusOs, StatusOs[]> = {
      ABERTA:                ['AGUARDANDO_APROVACAO', 'APROVADA', 'EM_EXECUCAO', 'CANCELADA'],
      AGUARDANDO_APROVACAO:  ['APROVADA', 'CANCELADA'],
      APROVADA:              ['EM_EXECUCAO', 'CANCELADA'],
      EM_EXECUCAO:           ['AGUARDANDO_PECA', 'PRONTA', 'CANCELADA'],
      AGUARDANDO_PECA:       ['EM_EXECUCAO', 'CANCELADA'],
      PRONTA:                ['ENTREGUE', 'CANCELADA'],
      ENTREGUE:              [],
      CANCELADA:             [],
    };
    if (!transicoes[atual].includes(novo)) {
      throw new BusinessRuleError(`Transição inválida: ${atual} → ${novo}`);
    }
  }

  private async executarEntrega(os: OrdemServico, kmSaida: number, userId: string) {
    // 1. Atualizar KM do veículo
    await this.prisma.veiculo.update({
      where: { id: os.veiculoId },
      data: { km: kmSaida }
    });
    // 2. Liberar alocação de vaga
    await this.prisma.alocacao.updateMany({
      where: { ordemServicoId: os.id, ativa: true },
      data: { ativa: false, fim: new Date() }
    });
    // 3. Baixar estoque de peças
    const pecas = os.itens.filter(i => i.tipo === 'PECA' && !i.fornecidoPeloCliente);
    for (const peca of pecas) {
      if (peca.produtoId) {
        await estoqueService.registrarMovimentacao({
          produtoId: peca.produtoId,
          tipo: 'SAIDA',
          quantidade: Number(peca.quantidade),
          osId: os.id,
          motivo: `OS ${os.numero}`,
        }, userId);
      }
    }
    // 4. Calcular e registrar comissões
    await this.calcularComissoes(os, userId);
  }

  private async calcularComissoes(os: any, userId: string) {
    const funcionarios = [...new Set(os.itens
      .filter((i: any) => i.tipo === 'MAO_OBRA' && i.funcionarioId)
      .map((i: any) => i.funcionarioId))];

    for (const funcId of funcionarios) {
      const func = await this.prisma.funcionario.findUnique({ where: { id: funcId as string } });
      if (!func) continue;

      const itensFuncionario = os.itens.filter(
        (i: any) => i.funcionarioId === funcId && i.tipo === 'MAO_OBRA'
      );
      const base = itensFuncionario.reduce((sum: number, i: any) => sum + Number(i.total), 0);

      const valor = func.tipoComissao === 'PERCENTUAL'
        ? base * Number(func.percentualComissao)
        : Number(func.percentualComissao);

      await this.prisma.comissao.create({
        data: { ordemServicoId: os.id, funcionarioId: funcId as string, valor, base, createdBy: userId }
      });
    }
  }
}
```

### Tabela adicional — Comissao e Sequencia

```prisma
// Adicionar ao schema Prisma do tenant

model Comissao {
  id              String   @id @default(uuid())
  ordemServicoId  String   @map("ordem_servico_id")
  funcionarioId   String   @map("funcionario_id")
  valor           Decimal
  base            Decimal  // valor base sobre o qual a comissão foi calculada
  paga            Boolean  @default(false)
  pagaEm          DateTime? @map("paga_em")
  createdAt       DateTime @default(now()) @map("created_at")
  createdBy       String   @map("created_by")

  ordemServico    OrdemServico @relation(fields: [ordemServicoId], references: [id])
  funcionario     Funcionario  @relation(fields: [funcionarioId], references: [id])

  @@map("comissoes")
}

model Sequencia {
  chave  String @id  // ex: 'os_numero'
  valor  Int    @default(0)

  @@map("sequencias")
}
```

---

## ui.md — Interface

### Páginas

**`/os`** — DataGrid com filtros de status (tabs), busca por número/cliente/placa, período
**`/os/nova`** — wizard de criação: 1) Selecionar cliente/veículo, 2) KM + dados, 3) Alocar vaga (opcional)
**`/os/:id`** — página principal da OS:
  - Header: número, status badge, cliente, veículo, KM, previsão de entrega
  - Botões de transição de status contextuais (apenas transições válidas aparecem)
  - Grupos de itens com subtotal (acordeão expansível)
  - Adicionar grupo, adicionar item (PECA ou MAO_OBRA)
  - Resumo financeiro: total peças, mão de obra, desconto, total
  - Ações: gerar PDF, enviar WhatsApp, alocar vaga

### Componentes

**`<OsStatusBadge />`** — badge com cor por status
**`<OsStatusActions />`** — botões de transição contextuais (apenas válidas)
**`<OsGrupoAccordion />`** — acordeão expansível com lista de itens e subtotal
**`<AdicionarItemDialog />`** — dialog com toggle PECA/MAO_OBRA:
  - PECA: busca produto (autocomplete), qtd, preço (pré-preenchido do estoque), desconto
  - MAO_OBRA: seleciona TipoServico, seleciona Funcionario, consulta tempário automaticamente, ajusta horas, calcula valor
**`<OsResumoFinanceiro />`** — card sticky com totais e desconto global editável
**`<OsPdfViewer />`** — preview e download do PDF gerado

### Estados especiais

- Item "fornecido pelo cliente": linha com estilo diferente (itálico + badge)
- OS em AGUARDANDO_PECA: alert banner destacado no topo
- Ao fechar OS como ENTREGUE: dialog de confirmação com resumo (km saída, total, peças baixadas)
- Histórico de status na OS: timeline lateral ou modal

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/05-os/spec-completo.md

Dependências prontas: MOD-01, MOD-02, MOD-03, MOD-04 completos.

Tarefa: Implementar MOD-05 completo. Este é o módulo mais complexo.
Ordem:
1. Adicionar modelos Comissao e Sequencia ao schema Prisma + migration
2. Zod schemas em /packages/shared/schemas/os.schema.ts
3. OsService com state machine, cálculo de totais, entrega completa
4. Integração com EstoqueService (baixa) e PatioService (liberar vaga)
5. Rotas Fastify
6. Template PDF com @react-pdf/renderer espelhando OS de referência
7. Hooks React Query
8. Páginas e componentes MUI — wizard de criação + página de detalhes

Este módulo integra MOD-02 (patio), MOD-03 (estoque) e MOD-04 (serviços).
Importar os services correspondentes, não reimplementar a lógica.
Executar checklist GLOBAL_SKILL ao finalizar.
```