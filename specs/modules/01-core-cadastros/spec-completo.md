# MOD-01 — Core Cadastros

> **Dependências:** Foundation (auth, multitenancy, convenções)  
> **Bloqueado por:** Nenhum — primeiro módulo a implementar  
> **Bloqueia:** Todos os outros módulos

---

## spec.md — Regras de Negócio

### Cliente
- Cliente pode ser PF (CPF) ou PJ (CNPJ)
- Um cliente pode ter N veículos
- Documento (CPF/CNPJ) deve ser validado em formato, não em unicidade (cliente pode ter cadastro duplicado por erro — alertar mas não bloquear)
- Deletar cliente: soft delete apenas se não houver OS ativa vinculada. Se houver, retornar `BUSINESS_RULE` com mensagem explicativa
- Busca: por nome, documento, telefone, e-mail, placa de qualquer veículo vinculado

### Veículo
- Placa deve ser única no tenant (formato brasileiro: ABC-1234 ou Mercosul ABC1D23)
- KM deve ser atualizado a cada OS: ao abrir OS informar km atual; ao fechar OS o km do veículo é atualizado
- `dadosTecnicos` (JSON) é populado pelo MOD-09 (Pesquisa Veículo) via job assíncrono — não é obrigatório no cadastro
- Um veículo sem cliente é inválido — sempre vinculado

### Funcionário
- Especialidades são tags livres do enum definido (mas podem adicionar custom)
- `tipoComissao`: PERCENTUAL (% sobre mão de obra que executou) ou VALOR_FIXO (por OS concluída)
- Funcionário inativo não pode ser alocado a novas OS
- Funcionário com `role = MECHANIC` no sistema de usuários deve ter um `funcionario` vinculado obrigatoriamente

### Fornecedor
- Cadastro simples, sem validações críticas além de nome obrigatório
- Um fornecedor pode fornecer N produtos (via ProdutoFornecedor)

---

## api.md — Rotas

### Clientes

```
GET    /api/v1/clientes              → lista paginada
POST   /api/v1/clientes              → criar
GET    /api/v1/clientes/:id          → detalhes + veículos
PUT    /api/v1/clientes/:id          → atualizar
DELETE /api/v1/clientes/:id          → soft delete (verificar OS ativas)
GET    /api/v1/clientes/:id/historico → OS históricas do cliente
```

### Veículos

```
GET    /api/v1/veiculos              → lista paginada (filtro: clienteId, placa)
POST   /api/v1/veiculos              → criar (requer clienteId)
GET    /api/v1/veiculos/:id          → detalhes + histórico OS
PUT    /api/v1/veiculos/:id          → atualizar
DELETE /api/v1/veiculos/:id          → soft delete (verificar OS ativas)
POST   /api/v1/veiculos/:id/pesquisar → trigger pesquisa placa (BullMQ) → { jobId }
```

### Funcionários

```
GET    /api/v1/funcionarios          → lista paginada (filtro: ativo, especialidade)
POST   /api/v1/funcionarios          → criar
GET    /api/v1/funcionarios/:id      → detalhes + produtividade resumida
PUT    /api/v1/funcionarios/:id      → atualizar
DELETE /api/v1/funcionarios/:id      → soft delete (verificar OS ativas)
GET    /api/v1/funcionarios/:id/comissoes?mes=2024-12 → comissões do período
```

### Fornecedores

```
GET    /api/v1/fornecedores          → lista paginada
POST   /api/v1/fornecedores          → criar
GET    /api/v1/fornecedores/:id      → detalhes
PUT    /api/v1/fornecedores/:id      → atualizar
DELETE /api/v1/fornecedores/:id      → soft delete
```

### Zod Schemas (em /packages/shared/schemas/cadastros.schema.ts)

```typescript
import { z } from 'zod';

export const ClienteSchema = z.object({
  tipo: z.enum(['PF', 'PJ']).default('PF'),
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  endereco: z.object({
    logradouro: z.string().optional(),
    numero: z.string().optional(),
    bairro: z.string().optional(),
    cidade: z.string().optional(),
    uf: z.string().length(2).optional(),
    cep: z.string().optional(),
  }).optional(),
  observacoes: z.string().optional(),
});

export const VeiculoSchema = z.object({
  clienteId: z.string().uuid(),
  placa: z.string().regex(/^[A-Z]{3}[0-9]{1}[A-Z0-9]{1}[0-9]{2}$|^[A-Z]{3}-[0-9]{4}$/, 'Placa inválida'),
  chassi: z.string().optional(),
  renavam: z.string().optional(),
  marca: z.string().min(1),
  modelo: z.string().min(1),
  ano: z.number().int().min(1900).max(new Date().getFullYear() + 1),
  cor: z.string().optional(),
  km: z.number().int().min(0).default(0),
  combustivel: z.string().optional(),
});

export const FuncionarioSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  especialidades: z.array(z.string()).default([]),
  tipoComissao: z.enum(['PERCENTUAL', 'VALOR_FIXO']).default('PERCENTUAL'),
  percentualComissao: z.number().min(0).max(1).optional(),
  valorHora: z.number().positive().optional(),
});

export const FornecedorSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  contato: z.string().optional(),
});
```

---

## ui.md — Interface

### Páginas

**`/clientes`** — DataGrid com colunas: Nome, Documento, Telefone, Qtd Veículos, Ações  
**`/clientes/novo`** — Formulário cliente + opção de já adicionar veículo  
**`/clientes/:id`** — Perfil do cliente: dados + lista de veículos + últimas OS (timeline)  
**`/veiculos`** — DataGrid com colunas: Placa, Marca/Modelo, Ano, Cliente, KM, Ações  
**`/veiculos/:id`** — Perfil do veículo: dados técnicos (se pesquisado) + histórico de OS  
**`/funcionarios`** — DataGrid com status ativo/inativo, especialidades como chips  
**`/funcionarios/:id`** — Perfil com gráfico de produtividade mensal e comissões  
**`/fornecedores`** — DataGrid simples  

### Componentes específicos

**`<VeiculoCard />`** — card compacto usado em busca rápida e seleção em OS (placa em destaque, marca/modelo/ano abaixo)  
**`<ClienteSearch />`** — autocomplete que busca por nome, documento ou placa do veículo  
**`<EspecialidadeChip />`** — chip colorido por categoria de especialidade  
**`<StatusFuncionario />`** — badge ativo/inativo com cor  

### Estados de UI obrigatórios

Todo DataGrid deve ter:
- Estado de loading (Skeleton rows)
- Estado vazio (ilustração + CTA "Cadastrar primeiro X")
- Estado de erro (Alert com botão retry)
- Busca com debounce 300ms
- Confirmação de exclusão (Dialog com aviso sobre soft delete)

---

## data.md — Dados de Seed para Desenvolvimento

```typescript
// seed/tenant-defaults.ts
export async function seedTenantDefaults(prisma: PrismaClient) {
  // Tipos de serviço padrão para nova oficina
  const tiposServico = [
    { nome: 'Troca de Óleo e Filtro', categoria: 'LUBRIFICACAO' },
    { nome: 'Revisão de Freios', categoria: 'FREIOS' },
    { nome: 'Alinhamento', categoria: 'SUSPENSAO' },
    { nome: 'Balanceamento', categoria: 'SUSPENSAO' },
    { nome: 'Troca de Correia Dentada', categoria: 'MOTOR' },
    { nome: 'Diagnóstico Eletrônico (Scanner)', categoria: 'OUTROS' },
    { nome: 'Revisão Completa', categoria: 'REVISAO' },
  ];

  await prisma.tipoServico.createMany({ data: tiposServico, skipDuplicates: true });

  // Template de checklist de entrada padrão
  const template = await prisma.checklistTemplate.create({
    data: {
      nome: 'Checklist de Entrada Padrão',
      tipo: 'ENTRADA',
    },
  });

  const itensChecklist = [
    { categoria: 'Documentação', descricao: 'CRV/CRLV presente', tipo: 'SEMAFORO', ordem: 1 },
    { categoria: 'Carroceria', descricao: 'Amassados/Arranhões laterais', tipo: 'SEMAFORO', ordem: 2 },
    { categoria: 'Carroceria', descricao: 'Para-choques dianteiro', tipo: 'SEMAFORO', ordem: 3 },
    { categoria: 'Pneus', descricao: 'Calibragem dianteira', tipo: 'NUMERO', ordem: 4 },
    { categoria: 'Pneus', descricao: 'Calibragem traseira', tipo: 'NUMERO', ordem: 5 },
    { categoria: 'Fluidos', descricao: 'Nível de óleo do motor', tipo: 'SEMAFORO', ordem: 6 },
    { categoria: 'Fluidos', descricao: 'Nível do líquido de arrefecimento', tipo: 'SEMAFORO', ordem: 7 },
    { categoria: 'Combustível', descricao: 'Nível de combustível', tipo: 'TEXTO', ordem: 8 },
    { categoria: 'Itens do Cliente', descricao: 'Objetos de valor no interior', tipo: 'TEXTO', ordem: 9 },
    { categoria: 'Fotos', descricao: 'Fotos gerais de entrada', tipo: 'FOTO', ordem: 10 },
  ];

  await prisma.checklistTemplateItem.createMany({
    data: itensChecklist.map(i => ({ ...i, templateId: template.id })),
  });
}
```

---

## Instrução para o agente ao iniciar este módulo

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/multitenancy.md
4. /specs/foundation/auth-rbac.md
5. /specs/foundation/api-conventions.md
6. /specs/foundation/data-model.md
7. /specs/modules/01-core-cadastros/ (todos os arquivos)

Tarefa: Implementar o MOD-01 completo.
Ordem de execução:
1. Gerar schema.prisma com as entidades deste módulo
2. Gerar schemas Zod em /packages/shared/schemas/cadastros.schema.ts
3. Implementar ClienteService, VeiculoService, FuncionarioService, FornecedorService
4. Implementar rotas Fastify para cada entidade
5. Implementar hooks React Query (useClientes, useVeiculo, etc.)
6. Implementar páginas e componentes MUI conforme ui.md
7. Implementar seed de dados padrão

Não implementar nada relacionado a OS, Estoque, Pátio ou outros módulos.
Ao terminar, rodar o checklist da GLOBAL_SKILL.md antes de considerar concluído.
```

---