# foundation/data-model.md

## Schema Prisma Completo — Tenant

> Este arquivo define o schema base que será replicado para cada tenant.
> Rodar dentro do schema do tenant, nunca no schema platform.

```prisma
// schema.prisma — Tenant Schema

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================
// CADASTROS BASE
// ============================================

model Cliente {
  id          String    @id @default(uuid())
  tipo        TipoCliente @default(PF)
  nome        String
  documento   String?   // CPF ou CNPJ
  email       String?
  telefone    String?
  whatsapp    String?
  endereco    Json?     // { logradouro, numero, bairro, cidade, uf, cep }
  observacoes String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")
  createdBy   String?   @map("created_by")
  updatedBy   String?   @map("updated_by")
  deletedAt   DateTime? @map("deleted_at")

  veiculos    Veiculo[]
  ordensServico OrdemServico[]

  @@map("clientes")
}

enum TipoCliente { PF PJ }

model Veiculo {
  id            String    @id @default(uuid())
  clienteId     String    @map("cliente_id")
  placa         String    @unique
  chassi        String?
  renavam       String?
  marca         String
  modelo        String
  ano           Int
  cor           String?
  km            Int       @default(0)
  combustivel   String?
  // Dados enriquecidos cacheados da API de pesquisa
  dadosTecnicos Json?     @map("dados_tecnicos")
  // { motor, cilindradas, potencia, torque, oleo, capacidadeOleo,
  //   tabelaFipe, planoRevisao, torqueApertos }
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  createdBy     String?   @map("created_by")
  updatedBy     String?   @map("updated_by")
  deletedAt     DateTime? @map("deleted_at")

  cliente       Cliente   @relation(fields: [clienteId], references: [id])
  ordensServico OrdemServico[]

  @@map("veiculos")
}

model Funcionario {
  id            String    @id @default(uuid())
  nome          String
  documento     String?   // CPF
  email         String?
  telefone      String?
  especialidades String[]  // ['freios', 'motor', 'eletrica', 'suspensao']
  tipoComissao  TipoComissao @default(PERCENTUAL) @map("tipo_comissao")
  percentualComissao Decimal? @map("percentual_comissao") // ex: 0.10 = 10%
  valorHora     Decimal?  @map("valor_hora")
  ativo         Boolean   @default(true)
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  deletedAt     DateTime? @map("deleted_at")

  usuario       Usuario?
  alocacoes     Alocacao[]
  osItems       OsItem[]  // itens de mão de obra executados por ele

  @@map("funcionarios")
}

enum TipoComissao { PERCENTUAL VALOR_FIXO }

model Fornecedor {
  id        String    @id @default(uuid())
  nome      String
  documento String?
  email     String?
  telefone  String?
  contato   String?
  ativo     Boolean   @default(true)
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")
  deletedAt DateTime? @map("deleted_at")

  produtos  ProdutoFornecedor[]
  pedidos   PedidoCompra[]

  @@map("fornecedores")
}

// ============================================
// PÁTIO
// ============================================

model Vaga {
  id          String    @id @default(uuid())
  codigo      String    // ex: "A1", "ELEV-2"
  nome        String    // ex: "Elevador 1", "Baia Externa 3"
  tipo        TipoVaga
  status      StatusVaga @default(LIVRE)
  capacidade  Int       @default(1)
  observacoes String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  alocacoes   Alocacao[]

  @@map("vagas")
}

enum TipoVaga {
  ELEVADOR
  BAIA_INTERNA
  BAIA_EXTERNA
  AREA_LAVAGEM
  AREA_FUNILARIA
  ESTACIONAMENTO
}

enum StatusVaga { LIVRE OCUPADA RESERVADA MANUTENCAO }

model Alocacao {
  id            String    @id @default(uuid())
  vagaId        String    @map("vaga_id")
  ordemServicoId String   @map("ordem_servico_id")
  funcionarioId String?   @map("funcionario_id")
  inicio        DateTime  @default(now())
  fim           DateTime?
  ativa         Boolean   @default(true)

  vaga          Vaga      @relation(fields: [vagaId], references: [id])
  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  funcionario   Funcionario? @relation(fields: [funcionarioId], references: [id])

  @@map("alocacoes")
}

// ============================================
// ESTOQUE
// ============================================

model Produto {
  id              String    @id @default(uuid())
  codigo          String?   @unique  // código interno
  partNumber      String?   @map("part_number")
  nome            String
  descricao       String?
  categoria       CategoriaProduto
  unidade         String    @default("UN") // UN, L, KG, M
  precoCompra     Decimal   @default(0) @map("preco_compra")
  precoVenda      Decimal   @default(0) @map("preco_venda")
  estoque         Decimal   @default(0)
  estoqueMinimo   Decimal   @default(0) @map("estoque_minimo")
  localizacao     String?   // prateleira/gaveta
  ativo           Boolean   @default(true)
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  deletedAt       DateTime? @map("deleted_at")

  movimentacoes   MovimentacaoEstoque[]
  fornecedores    ProdutoFornecedor[]
  osItems         OsItem[]

  @@map("produtos")
}

enum CategoriaProduto {
  PECA
  FLUIDO
  FILTRO
  FERRAMENTA
  CONSUMIVEL
  OUTROS
}

model MovimentacaoEstoque {
  id          String    @id @default(uuid())
  produtoId   String    @map("produto_id")
  tipo        TipoMovimentacao
  quantidade  Decimal
  custo       Decimal?  // custo unitário nesta movimentação
  motivo      String?
  osId        String?   @map("os_id")  // se saída por OS
  pedidoId    String?   @map("pedido_id") // se entrada por pedido de compra
  userId      String    @map("user_id")
  createdAt   DateTime  @default(now()) @map("created_at")

  produto     Produto   @relation(fields: [produtoId], references: [id])

  @@map("movimentacoes_estoque")
}

enum TipoMovimentacao { ENTRADA SAIDA AJUSTE_POSITIVO AJUSTE_NEGATIVO }

model ProdutoFornecedor {
  produtoId    String  @map("produto_id")
  fornecedorId String  @map("fornecedor_id")
  codigoFornecedor String? @map("codigo_fornecedor")
  precoUltimo  Decimal? @map("preco_ultimo")

  produto      Produto    @relation(fields: [produtoId], references: [id])
  fornecedor   Fornecedor @relation(fields: [fornecedorId], references: [id])

  @@id([produtoId, fornecedorId])
  @@map("produto_fornecedores")
}

model PedidoCompra {
  id           String    @id @default(uuid())
  fornecedorId String    @map("fornecedor_id")
  status       StatusPedido @default(RASCUNHO)
  total        Decimal   @default(0)
  observacoes  String?
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")
  createdBy    String?   @map("created_by")

  fornecedor   Fornecedor @relation(fields: [fornecedorId], references: [id])
  itens        PedidoCompraItem[]

  @@map("pedidos_compra")
}

enum StatusPedido { RASCUNHO ENVIADO RECEBIDO CANCELADO }

model PedidoCompraItem {
  id          String  @id @default(uuid())
  pedidoId    String  @map("pedido_id")
  produtoId   String  @map("produto_id")
  quantidade  Decimal
  precoUnitario Decimal @map("preco_unitario")

  pedido      PedidoCompra @relation(fields: [pedidoId], references: [id])

  @@map("pedidos_compra_itens")
}

// ============================================
// SERVIÇOS E TEMPÁRIO
// ============================================

model TipoServico {
  id          String    @id @default(uuid())
  nome        String
  categoria   CategoriaServico
  descricao   String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")

  tempario    Tempario[]

  @@map("tipos_servico")
}

enum CategoriaServico {
  FREIOS
  SUSPENSAO
  MOTOR
  CAMBIO
  ELETRICA
  AR_CONDICIONADO
  FUNILARIA
  LUBRIFICACAO
  REVISAO
  OUTROS
}

model Tempario {
  id            String  @id @default(uuid())
  tipoServicoId String  @map("tipo_servico_id")
  marca         String?
  modelo        String?
  anoInicio     Int?    @map("ano_inicio")
  anoFim        Int?    @map("ano_fim")
  tempoHoras    Decimal @map("tempo_horas") // horas de mão de obra padrão

  tipoServico   TipoServico @relation(fields: [tipoServicoId], references: [id])

  @@map("tempario")
}

// ============================================
// ORDEM DE SERVIÇO
// ============================================

model OrdemServico {
  id            String    @id @default(uuid())
  numero        String    @unique // OS-0001, OS-0002 — gerado na app
  clienteId     String    @map("cliente_id")
  veiculoId     String    @map("veiculo_id")
  status        StatusOs  @default(ABERTA)
  kmEntrada     Int       @map("km_entrada")
  kmSaida       Int?      @map("km_saida")
  previsaoEntrega DateTime? @map("previsao_entrega")
  descricaoCliente String? @map("descricao_cliente") // problema relatado
  observacoes   String?
  desconto      Decimal   @default(0)
  totalPecas    Decimal   @default(0) @map("total_pecas")
  totalMaoObra  Decimal   @default(0) @map("total_mao_obra")
  total         Decimal   @default(0)
  aprovadoEm    DateTime? @map("aprovado_em")
  iniciadoEm    DateTime? @map("iniciado_em")
  concluidoEm   DateTime? @map("concluido_em")
  entregueEm    DateTime? @map("entregue_em")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  createdBy     String?   @map("created_by")
  updatedBy     String?   @map("updated_by")
  deletedAt     DateTime? @map("deleted_at")

  cliente       Cliente   @relation(fields: [clienteId], references: [id])
  veiculo       Veiculo   @relation(fields: [veiculoId], references: [id])
  itens         OsItem[]
  grupos        OsGrupo[]
  checklist     Checklist?
  alocacoes     Alocacao[]
  diagnosticos  DiagnosticoIa[]

  @@map("ordens_servico")
}

enum StatusOs {
  ABERTA
  AGUARDANDO_APROVACAO
  APROVADA
  EM_EXECUCAO
  AGUARDANDO_PECA
  PRONTA
  ENTREGUE
  CANCELADA
}

// Agrupamentos dentro da OS (espelhando OS de referência: FREIOS ABS, EMBREAGEM, etc)
model OsGrupo {
  id            String  @id @default(uuid())
  ordemServicoId String @map("ordem_servico_id")
  nome          String  // ex: "FREIOS ABS", "SINCRONISMO DO MOTOR"
  ordem         Int     @default(0)
  subtotal      Decimal @default(0)

  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  itens         OsItem[]

  @@map("os_grupos")
}

model OsItem {
  id              String    @id @default(uuid())
  ordemServicoId  String    @map("ordem_servico_id")
  grupoId         String?   @map("grupo_id")
  tipo            TipoOsItem
  produtoId       String?   @map("produto_id")       // se PECA
  tipoServicoId   String?   @map("tipo_servico_id")  // se MAO_OBRA
  funcionarioId   String?   @map("funcionario_id")   // técnico responsável
  descricao       String    // SNAPSHOT do nome
  quantidade      Decimal   @default(1)
  precoUnitario   Decimal   @map("preco_unitario")   // SNAPSHOT do preço
  desconto        Decimal   @default(0)
  total           Decimal
  fornecidoPeloCliente Boolean @default(false) @map("fornecido_pelo_cliente")
  observacoes     String?
  createdAt       DateTime  @default(now()) @map("created_at")

  ordemServico    OrdemServico  @relation(fields: [ordemServicoId], references: [id])
  grupo           OsGrupo?      @relation(fields: [grupoId], references: [id])
  produto         Produto?      @relation(fields: [produtoId], references: [id])
  funcionario     Funcionario?  @relation(fields: [funcionarioId], references: [id])

  @@map("os_itens")
}

enum TipoOsItem { PECA MAO_OBRA }

// ============================================
// CHECKLIST / DVI
// ============================================

model ChecklistTemplate {
  id        String    @id @default(uuid())
  nome      String    // "Entrada Padrão", "Saída", "Inspeção Completa"
  tipo      TipoChecklist
  ativo     Boolean   @default(true)
  createdAt DateTime  @default(now()) @map("created_at")

  itens     ChecklistTemplateItem[]
  instancias Checklist[]

  @@map("checklist_templates")
}

enum TipoChecklist { ENTRADA SAIDA DVI INSPECAO }

model ChecklistTemplateItem {
  id          String  @id @default(uuid())
  templateId  String  @map("template_id")
  categoria   String  // "Freios", "Pneus", "Fluidos", "Iluminação"
  descricao   String  // "Espessura do disco dianteiro", "Nível do óleo"
  tipo        TipoItemChecklist @default(SEMAFORO)
  obrigatorio Boolean @default(false)
  ordem       Int     @default(0)

  template    ChecklistTemplate @relation(fields: [templateId], references: [id])

  @@map("checklist_template_itens")
}

enum TipoItemChecklist { SEMAFORO TEXTO NUMERO FOTO ASSINATURA }

model Checklist {
  id            String    @id @default(uuid())
  ordemServicoId String   @unique @map("ordem_servico_id")
  templateId    String    @map("template_id")
  tipo          TipoChecklist
  assinaturaUrl String?   @map("assinatura_url") // URL no R2
  concluidoEm  DateTime? @map("concluido_em")
  createdAt     DateTime  @default(now()) @map("created_at")
  createdBy     String?   @map("created_by")

  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  template      ChecklistTemplate @relation(fields: [templateId], references: [id])
  respostas     ChecklistResposta[]

  @@map("checklists")
}

model ChecklistResposta {
  id            String  @id @default(uuid())
  checklistId   String  @map("checklist_id")
  itemDescricao String  @map("item_descricao") // snapshot do template
  categoria     String
  status        StatusSemaforo? // para tipo SEMAFORO
  valor         String?         // para tipo TEXTO/NUMERO
  observacao    String?
  fotos         String[]        // URLs no R2

  checklist     Checklist @relation(fields: [checklistId], references: [id])

  @@map("checklist_respostas")
}

enum StatusSemaforo { OK ATENCAO CRITICO }

// ============================================
// DIAGNÓSTICO IA
// ============================================

model DiagnosticoIa {
  id              String    @id @default(uuid())
  ordemServicoId  String    @map("ordem_servico_id")
  dtcs            String[]  // códigos DTC informados
  sintomas        String?
  historico       Json      // array de mensagens { role, content, timestamp }
  status          StatusDiagnostico @default(EM_ANDAMENTO)
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  createdBy       String    @map("created_by")

  ordemServico    OrdemServico @relation(fields: [ordemServicoId], references: [id])

  @@map("diagnosticos_ia")
}

enum StatusDiagnostico { EM_ANDAMENTO CONCLUIDO }

// ============================================
// USUÁRIOS (dentro do tenant)
// ============================================

model Usuario {
  id            String    @id @default(uuid())
  clerkId       String    @unique @map("clerk_id")
  nome          String
  email         String    @unique
  role          Role
  funcionarioId String?   @unique @map("funcionario_id")
  ativo         Boolean   @default(true)
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")

  funcionario   Funcionario? @relation(fields: [funcionarioId], references: [id])

  @@map("usuarios")
}

enum Role { OWNER MANAGER RECEPTIONIST MECHANIC CUSTOMER }

// ============================================
// CONFIGURAÇÕES DO TENANT
// ============================================

model Configuracao {
  id              String  @id @default(uuid())
  nomeOficina     String  @map("nome_oficina")
  cnpj            String?
  telefone        String?
  email           String?
  endereco        Json?
  logoUrl         String? @map("logo_url")
  valorHoraPadrao Decimal? @map("valor_hora_padrao")
  whatsappToken   String? @map("whatsapp_token")
  updatedAt       DateTime @updatedAt @map("updated_at")
  updatedBy       String?  @map("updated_by")

  @@map("configuracoes")
}
```

---

## Diagrama de Relações (resumido)

```
Cliente ──< Veiculo ──< OrdemServico >── OsGrupo ──< OsItem >── Produto
                              │                                └── Funcionario
                              │
                              ├── Checklist ──< ChecklistResposta
                              ├── Alocacao >── Vaga
                              │               └── Funcionario
                              └── DiagnosticoIa

Estoque: Produto ──< MovimentacaoEstoque
         Produto >── Fornecedor (via ProdutoFornecedor)
         PedidoCompra >── Fornecedor
         PedidoCompra ──< PedidoCompraItem >── Produto

Serviços: TipoServico ──< Tempario
          TipoServico ──< OsItem (via snapshot)
```

---

---
