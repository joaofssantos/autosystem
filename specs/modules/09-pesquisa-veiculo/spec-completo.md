# MOD-09 — Pesquisa de Veículo

> **Dependências:** Foundation, MOD-01 (Veiculo)
> **Bloqueado por:** MOD-01
> **Bloqueia:** MOD-10 (IA usa dadosTecnicos do veículo)
> **Pode ser implementado em paralelo com MOD-06, MOD-07, MOD-08**

---

## spec.md — Regras de Negócio

### Fontes de dados
- **Tabela FIPE:** API pública `https://parallelum.com.br/fipe/api/v1`
- **Dados do veículo por placa:** API paga (sugestão: `https://apigratis.com.br` ou `https://wdapi2.com.br`) — configurável via env
- **Ficha técnica:** combinar dados da FIPE + base interna de fichas por marca/modelo/ano
- **Plano de revisão:** base interna (JSON por marca/modelo) ou API especializada
- **Tabela de torque:** base interna (JSON por marca/modelo/motor)
- **Part number:** busca textual na tabela `produtos` do tenant + API externa (TecDoc se disponível)

### Fluxo de consulta por placa
1. Verificar cache Redis (chave: `veiculo:{placa}`) — TTL 24h
2. Se não cacheado, enfileirar job BullMQ
3. Job consulta API de placa → retorna dados brutos
4. Normalizar e enriquecer com dados FIPE
5. Salvar resultado em `Veiculo.dadosTecnicos` (JSON)
6. Publicar no Redis para polling do frontend
7. Frontend faz polling em `/veiculos/pesquisa/:jobId/status`

### dadosTecnicos (JSON cacheado no Veiculo)
```typescript
interface DadosTecnicos {
  // Identificação
  chassi?:       string;
  motor?:        string;
  cilindradas?:  number;
  potencia?:     string;   // ex: "120 cv"
  torqueMotor?:  string;   // ex: "17 kgfm"
  combustivel?:  string;
  cambio?:       string;

  // Dimensões e peso
  comprimento?:  number;   // mm
  largura?:      number;
  altura?:       number;
  pesoKg?:       number;

  // Fluidos recomendados
  oleoMotor?:    string;   // ex: "5W-30 API SN"
  capacidadeOleoL?: number;
  oleoGasolina?: string;
  fluido_freio?: string;
  fluido_cambio?: string;

  // Tabela FIPE
  fipe?: {
    codigo:      string;
    valor:       string;
    referencia:  string;   // mês/ano da consulta
  };

  // Plano de revisão
  planoRevisao?: {
    km:          number;
    descricao:   string;
    itens:       string[];
  }[];

  // Torque de apertos (N.m)
  torqueApertos?: {
    componente:  string;  // ex: "Velas de ignição"
    torque:      string;  // ex: "25 N.m"
  }[];

  // Metadados
  fonte?:        string;
  consultadoEm?: string;  // ISO datetime
}
```

### Ficha técnica
- Dados enriquecidos retornados ao frontend formatados para exibição
- Se `dadosTecnicos` já populado no veículo, retornar do cache sem nova consulta
- Forçar nova consulta com `?forcar=true`

### Part Number
- Busca primeiro na tabela `produtos` do tenant (`partNumber` field)
- Fallback: API TecDoc (se configurada via env `TECDOC_API_KEY`)
- Retorna lista de produtos compatíveis com preço do estoque quando disponível

---

## api.md — Rotas

```
POST /api/v1/pesquisa/placa
  { placa, veiculoId? }
  → { jobId } — enfileira consulta assíncrona

GET /api/v1/pesquisa/placa/:jobId/status
  → { status: 'pending'|'processing'|'done'|'error', dadosTecnicos? }

GET /api/v1/pesquisa/fipe
  ?marca=&modelo=&ano=&combustivel=
  → dados da tabela FIPE em tempo real

GET /api/v1/pesquisa/ficha/:veiculoId
  ?forcar=false
  → dadosTecnicos completos do veículo (do cache ou nova consulta)

GET /api/v1/pesquisa/revisao/:veiculoId
  → plano de revisão baseado em marca/modelo/ano

GET /api/v1/pesquisa/torque/:veiculoId
  → tabela de torque de apertos

GET /api/v1/pesquisa/partnumber
  ?q=&marca=&modelo=&ano=
  → produtos compatíveis (estoque do tenant + API externa)
```

### Job de consulta de placa

```typescript
// jobs/pesquisa-veiculo.job.ts
import { Worker, Queue } from 'bullmq';
import { redis } from '../lib/redis.js';

export const pesquisaQueue = new Queue('pesquisa-veiculo', { connection: redis });

export const pesquisaWorker = new Worker('pesquisa-veiculo', async (job) => {
  const { placa, veiculoId, tenantSchema } = job.data;

  await job.updateProgress(10);

  // 1. Consultar API de placa
  const dadosBrutos = await consultarApiPlaca(placa);
  await job.updateProgress(40);

  // 2. Consultar FIPE
  const fipe = await consultarFipe(dadosBrutos.marca, dadosBrutos.modelo, dadosBrutos.ano);
  await job.updateProgress(70);

  // 3. Normalizar e enriquecer
  const dadosTecnicos = normalizarDados(dadosBrutos, fipe);

  // 4. Salvar no Veiculo se veiculoId informado
  if (veiculoId) {
    const prisma = getPrismaClient(tenantSchema);
    await prisma.veiculo.update({
      where: { id: veiculoId },
      data: { dadosTecnicos }
    });
  }

  // 5. Cache Redis
  await redis.set(`veiculo:${placa}`, JSON.stringify(dadosTecnicos), 'EX', 86400);

  await job.updateProgress(100);
  return dadosTecnicos;
}, { connection: redis });
```

---

## ui.md — Interface

### Páginas

**`/pesquisa`** — hub de pesquisa técnica (destinado ao mecânico)

Layout em tabs:
- **Consulta por Placa** — input de placa + botão consultar + resultado
- **Tabela FIPE** — seleção marca/modelo/ano + resultado
- **Ficha Técnica** — exibe dadosTecnicos do veículo selecionado
- **Plano de Revisão** — timeline por KM
- **Torque de Apertos** — tabela por componente
- **Part Number** — busca de peças compatíveis

**Acesso rápido:** botão "Pesquisar veículo" na página de detalhes do Veículo (MOD-01) e na OS (MOD-05) que abre a ficha técnica do veículo da OS atual.

### Componentes

**`<PlacaSearch />`** — input com máscara + botão consultar + polling de progresso
**`<DadosTecnicosCard />`** — exibe os dados estruturados em seções (Identificação, Fluidos, Dimensões)
**`<PlanoRevisaoTimeline />`** — timeline vertical por KM com itens de cada revisão
**`<TorqueTable />`** — tabela componente/torque com ícone de busca
**`<FipeResultCard />`** — valor FIPE com referência e variação
**`<PartNumberResults />`** — lista de peças com badge "Em estoque" quando disponível

### Estados especiais
- Consulta em andamento: ProgressBar com etapas (Consultando placa → FIPE → Processando)
- Veículo sem dados técnicos: CTA "Consultar dados técnicos" com estimativa de tempo
- API de placa indisponível: fallback para busca manual por marca/modelo/ano

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/09-pesquisa-veiculo/spec-completo.md

Dependências prontas: MOD-01 completo (Veiculo com campo dadosTecnicos).

Tarefa: Implementar MOD-09 completo.
Ordem:
1. Job BullMQ pesquisa-veiculo com worker completo
2. Integração API FIPE (pública, sem auth)
3. PesquisaService com todos os métodos
4. Rotas Fastify com polling de job
5. Hooks React Query (usePesquisaPlaca, useFiche, useRevisao, useTorque)
6. Página /pesquisa com tabs e componentes

Variável de ambiente necessária:
PLACA_API_URL e PLACA_API_KEY (configurável, com mock para dev)
TECDOC_API_KEY (opcional — skippar busca externa se não configurado)

Executar checklist GLOBAL_SKILL ao finalizar.
```