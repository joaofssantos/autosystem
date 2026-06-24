# MOD-04 — Serviços e Tempário

> **Dependências:** Foundation, MOD-01
> **Bloqueado por:** MOD-01
> **Bloqueia:** MOD-05 (OS precisa selecionar tipos de serviço e consultar tempário)

---

## spec.md — Regras de Negócio

### Tipo de Serviço
- Cada serviço tem uma categoria (FREIOS, MOTOR, SUSPENSAO, etc.)
- O nome deve ser único dentro do tenant
- Serviço inativo não aparece na seleção de OS mas mantém histórico
- Seed de dados padrão é inserido ao provisionar o tenant (ver MOD-01 data.md)
- O tenant pode criar serviços customizados além dos padrão

### Tempário
- Associa um TipoServico a um tempo padrão de execução em horas
- Filtros de aplicação: marca, modelo, anoInicio, anoFim (todos opcionais)
- Lógica de resolução de tempário ao adicionar mão de obra em OS:
  1. Buscar tempário com marca + modelo + ano exato
  2. Se não encontrar, buscar por marca + modelo (sem ano)
  3. Se não encontrar, buscar apenas por tipoServicoId (genérico)
  4. Se não encontrar, retornar null (mecânico informa manualmente)
- Um serviço pode ter múltiplos registros de tempário (um por combinação marca/modelo/ano)
- `tempoHoras` é uma sugestão — o mecânico pode ajustar na OS

### Precificação de Mão de Obra
- Valor da hora vem de: `Funcionario.valorHora` (individual) ou `Configuracao.valorHoraPadrao` (fallback)
- Cálculo automático na OS: `valorMaoObra = tempoHoras * valorHora`
- Este módulo não implementa cálculo — apenas fornece os dados (tempário + valor hora)

---

## api.md — Rotas

```
GET    /api/v1/servicos                      → lista paginada (filtro: categoria, ativo)
POST   /api/v1/servicos                      → criar
GET    /api/v1/servicos/:id                  → detalhes
PUT    /api/v1/servicos/:id                  → atualizar
DELETE /api/v1/servicos/:id                  → inativar

GET    /api/v1/servicos/tempario             → lista completa de tempário
POST   /api/v1/servicos/tempario             → adicionar entrada de tempário
PUT    /api/v1/servicos/tempario/:id         → atualizar
DELETE /api/v1/servicos/tempario/:id         → remover

GET    /api/v1/servicos/tempario/resolver    → resolve tempo para combinação específica
  ?tipoServicoId=uuid&marca=Volkswagen&modelo=Gol&ano=2018
  → { tempoHoras: 2.5, fonte: 'exato' | 'modelo' | 'generico' | null }
```

### Zod Schemas

```typescript
// packages/shared/schemas/servicos.schema.ts
import { z } from 'zod';

export const TipoServicoSchema = z.object({
  nome: z.string().min(2).max(150),
  categoria: z.enum([
    'FREIOS','SUSPENSAO','MOTOR','CAMBIO',
    'ELETRICA','AR_CONDICIONADO','FUNILARIA',
    'LUBRIFICACAO','REVISAO','OUTROS'
  ]),
  descricao: z.string().optional(),
});

export const TemparioSchema = z.object({
  tipoServicoId: z.string().uuid(),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  anoInicio: z.number().int().min(1900).optional(),
  anoFim: z.number().int().optional(),
  tempoHoras: z.number().positive().multipleOf(0.25), // multiplo de 15min
});

export const ResolverTemparioQuerySchema = z.object({
  tipoServicoId: z.string().uuid(),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  ano: z.number().int().optional(),
});
```

### Service — resolução de tempário

```typescript
export class ServicosService {
  constructor(private prisma: PrismaClient) {}

  async resolverTempario(params: {
    tipoServicoId: string;
    marca?: string;
    modelo?: string;
    ano?: number;
  }): Promise<{ tempoHoras: number; fonte: string } | null> {
    const { tipoServicoId, marca, modelo, ano } = params;

    // Tentativa 1: exato (marca + modelo + ano dentro do range)
    if (marca && modelo && ano) {
      const exato = await this.prisma.tempario.findFirst({
        where: {
          tipoServicoId,
          marca,
          modelo,
          anoInicio: { lte: ano },
          anoFim: { gte: ano },
        }
      });
      if (exato) return { tempoHoras: Number(exato.tempoHoras), fonte: 'exato' };
    }

    // Tentativa 2: marca + modelo sem ano
    if (marca && modelo) {
      const porModelo = await this.prisma.tempario.findFirst({
        where: { tipoServicoId, marca, modelo, anoInicio: null, anoFim: null }
      });
      if (porModelo) return { tempoHoras: Number(porModelo.tempoHoras), fonte: 'modelo' };
    }

    // Tentativa 3: genérico (sem filtro de veículo)
    const generico = await this.prisma.tempario.findFirst({
      where: { tipoServicoId, marca: null, modelo: null }
    });
    if (generico) return { tempoHoras: Number(generico.tempoHoras), fonte: 'generico' };

    return null;
  }
}
```

---

## ui.md — Interface

### Páginas

**`/servicos`** — DataGrid com filtro por categoria (tabs ou chips), toggle ativo/inativo
**`/servicos/novo`** — formulário simples
**`/servicos/:id`** — detalhes + lista de entradas de tempário deste serviço (tabela editável inline)
**`/servicos/tempario`** — visão geral do tempário (tabela com filtros de marca/modelo)

### Componentes

**`<CategoriaServicoChip />`** — chip colorido por categoria (freios=vermelho, motor=laranja, etc.)
**`<TemparioInlineTable />`** — tabela editável de entradas de tempário dentro da página do serviço
**`<TemparioResolverWidget />`** — widget de consulta: seleciona serviço + marca/modelo/ano → exibe tempo calculado (útil para mecânico consultar antes de orçar)

### Estados

- DataGrid de serviços com agrupamento visual por categoria
- Tempário vazio para um serviço: CTA "Adicionar tempo padrão"
- Widget de resolução com indicação da fonte: badge "Exato", "Por modelo" ou "Genérico"

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/04-servicos/spec-completo.md

Dependências prontas: MOD-01 completo, seed de TipoServico padrão já implementado lá.

Tarefa: Implementar MOD-04 completo.
Ordem:
1. Verificar TipoServico e Tempario no schema Prisma
2. Zod schemas em /packages/shared/schemas/servicos.schema.ts
3. ServicosService com lógica de resolução de tempário (3 níveis de fallback)
4. Rotas Fastify incluindo endpoint de resolução de tempário
5. Hooks React Query (useServicos, useTempario, useResolverTempario)
6. Páginas e componentes MUI

Não implementar cálculo de mão de obra — isso é responsabilidade do MOD-05.
Executar checklist GLOBAL_SKILL ao finalizar.
```