# MOD-06 — Checklist / DVI

> **Dependências:** Foundation, MOD-01, MOD-05
> **Bloqueado por:** MOD-05
> **Bloqueia:** MOD-07 (dashboard exibe checklists pendentes)

---

## spec.md — Regras de Negócio

### Templates
- Template define a estrutura reutilizável do checklist
- Tipos: ENTRADA, SAIDA, DVI (Digital Vehicle Inspection), INSPECAO
- Itens do template têm categoria (ex: "Freios", "Pneus") e tipo de resposta
- Tipos de resposta: SEMAFORO (ok/atenção/crítico), TEXTO, NUMERO, FOTO, ASSINATURA
- Um template pode ser marcado como padrão por tipo — ao criar OS, checklist de ENTRADA é iniciado automaticamente com o template padrão
- Templates não podem ser deletados se houver instâncias vinculadas — apenas inativar

### Instância de Checklist
- Uma OS tem no máximo um checklist de ENTRADA e um de SAIDA
- DVI é um checklist especial enviado ao cliente para aprovação de orçamento
- Checklist só pode ser editado enquanto a OS não estiver ENTREGUE ou CANCELADA
- Ao concluir checklist, setar `concluidoEm`
- Assinatura digital: capturada como imagem base64 no frontend, salva como PNG no R2
- Fotos: upload direto para R2 via presigned URL — não passar pelo backend

### DVI — Digital Vehicle Inspection
- Itens com status CRITICO ou ATENCAO são destacados no relatório enviado ao cliente
- Cliente recebe link público (token temporário, 7 dias) para visualizar o DVI
- Cliente pode aprovar ou rejeitar itens pelo portal (integração com MOD-11)
- Aprovação do DVI pode transitar OS para AGUARDANDO_APROVACAO automaticamente

### Upload de Fotos
- Fluxo: frontend solicita presigned URL → upload direto para R2 → salva URL na resposta
- Máximo de 5 fotos por item do checklist
- Formatos aceitos: JPEG, PNG, WEBP
- Redimensionar no frontend antes do upload (max 1920x1080) para economizar storage

---

## api.md — Rotas

```
GET    /api/v1/checklist/templates           → lista templates ativos
POST   /api/v1/checklist/templates           → criar template
GET    /api/v1/checklist/templates/:id       → detalhes com itens
PUT    /api/v1/checklist/templates/:id       → atualizar
DELETE /api/v1/checklist/templates/:id       → inativar (verificar instâncias)
POST   /api/v1/checklist/templates/:id/itens → adicionar item
PUT    /api/v1/checklist/templates/:id/itens/:itemId → atualizar item
DELETE /api/v1/checklist/templates/:id/itens/:itemId → remover item

GET    /api/v1/os/:osId/checklist            → instância(s) de checklist da OS
POST   /api/v1/os/:osId/checklist            → iniciar checklist { templateId, tipo }
PUT    /api/v1/os/:osId/checklist/:id        → salvar respostas (parcial ou total)
POST   /api/v1/os/:osId/checklist/:id/concluir → marcar como concluído
POST   /api/v1/os/:osId/checklist/:id/assinar  → { assinaturaBase64 } → salva no R2

POST   /api/v1/checklist/upload-url          → { filename, contentType } → { presignedUrl, fileUrl }

GET    /api/v1/dvi/:token                    → visualização pública do DVI (sem auth)
POST   /api/v1/dvi/:token/aprovar            → cliente aprova itens { itensAprovados: string[] }
```

### Zod Schemas

```typescript
// packages/shared/schemas/checklist.schema.ts
import { z } from 'zod';

export const TemplateItemSchema = z.object({
  categoria: z.string().min(1).max(100),
  descricao: z.string().min(1).max(300),
  tipo: z.enum(['SEMAFORO','TEXTO','NUMERO','FOTO','ASSINATURA']),
  obrigatorio: z.boolean().default(false),
  ordem: z.number().int().default(0),
});

export const ChecklistTemplateSchema = z.object({
  nome: z.string().min(2).max(150),
  tipo: z.enum(['ENTRADA','SAIDA','DVI','INSPECAO']),
  itens: z.array(TemplateItemSchema).optional(),
});

export const RespostaItemSchema = z.object({
  checklistRespostaId: z.string().uuid().optional(), // se já existe
  itemDescricao: z.string(),
  categoria: z.string(),
  status: z.enum(['OK','ATENCAO','CRITICO']).optional(),
  valor: z.string().optional(),
  observacao: z.string().optional(),
  fotos: z.array(z.string().url()).default([]),
});

export const SalvarRespostasSchema = z.object({
  respostas: z.array(RespostaItemSchema),
});
```

### Geração de presigned URL (R2)

```typescript
// lib/r2.ts
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const r2 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY!,
    secretAccessKey: process.env.R2_SECRET_KEY!,
  },
});

export async function gerarPresignedUrl(key: string, contentType: string) {
  const command = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key,
    ContentType: contentType,
  });
  const url = await getSignedUrl(r2, command, { expiresIn: 300 }); // 5 min
  const fileUrl = `${process.env.R2_PUBLIC_URL}/${key}`;
  return { presignedUrl: url, fileUrl };
}
```

### Token de DVI público

```prisma
// Adicionar ao schema Prisma
model DviToken {
  id          String   @id @default(uuid())
  checklistId String   @map("checklist_id")
  token       String   @unique @default(uuid())
  expiresAt   DateTime @map("expires_at")
  usado       Boolean  @default(false)
  createdAt   DateTime @default(now()) @map("created_at")

  checklist   Checklist @relation(fields: [checklistId], references: [id])

  @@map("dvi_tokens")
}
```

---

## ui.md — Interface

### Páginas

**`/checklist/templates`** — lista de templates com tipo e quantidade de itens
**`/checklist/templates/:id`** — editor de template com itens arrastáveis (reordenar) e tipos de resposta
**`/os/:osId/checklist`** — interface de preenchimento do checklist:
  - Itens agrupados por categoria
  - SEMAFORO: três botões coloridos (verde/amarelo/vermelho)
  - FOTO: área de upload com preview de thumbnails
  - TEXTO/NUMERO: input simples
  - ASSINATURA: canvas de assinatura com botão "Limpar"
  - Progress bar de conclusão (X de Y itens preenchidos)
**`/dvi/:token`** — página pública de visualização do DVI (sem autenticação):
  - Logo da oficina, dados do veículo
  - Lista de itens com status colorido
  - Fotos expandíveis
  - Botão "Aprovar orçamento" (se aplicável)

### Componentes

**`<SemaforoInput />`** — três botões OK/ATENÇÃO/CRÍTICO com feedback visual
**`<FotoUploader />`** — área drag-and-drop + câmera mobile, preview, remoção
**`<AssinaturaCanvas />`** — canvas de assinatura com suporte a touch
**`<ChecklistProgress />`** — progress bar + contador "X de Y itens"
**`<DviRelatorio />`** — layout de relatório visual para o cliente (itens críticos em destaque)
**`<TemplateItemEditor />`** — formulário inline para adicionar/editar item do template

### Estados especiais

- Checklist com itens obrigatórios não preenchidos: botão "Concluir" desabilitado + lista dos pendentes
- Upload de foto em progresso: spinner sobre o thumbnail
- DVI expirado: página com mensagem e contato da oficina
- Assinatura: após capturar, exibir preview com opção de refazer

---

## Instrução para o agente

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/06-checklist/spec-completo.md

Dependências prontas: MOD-01, MOD-05 completos.
Schema Prisma já tem ChecklistTemplate, ChecklistTemplateItem, Checklist, ChecklistResposta.

Tarefa: Implementar MOD-06 completo.
Ordem:
1. Adicionar DviToken ao schema Prisma + migration
2. Implementar lib/r2.ts para presigned URLs
3. Zod schemas em /packages/shared/schemas/checklist.schema.ts
4. ChecklistService (templates, instâncias, respostas, DVI token)
5. Rotas Fastify incluindo rota pública /dvi/:token (sem tenantMiddleware)
6. Hooks React Query
7. Componentes de preenchimento (SemaforoInput, FotoUploader, AssinaturaCanvas)
8. Página pública de DVI

A rota /dvi/:token não usa tenantMiddleware — resolve o tenant via token no banco platform.
Executar checklist GLOBAL_SKILL ao finalizar.
```