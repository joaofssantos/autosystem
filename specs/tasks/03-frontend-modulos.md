# Frontend — Módulos com Backend Implementado

> O backend está avançado. Estas tarefas completam o lado do cliente para cada módulo.  
> Pré-requisito geral: VIS-001, VIS-002 e VIS-003 concluídos (navegação base funcionando).

---

## FE-001 — MOD-06 Checklist e DVI

**Depende de:** MOD-05 OS (backend ✅, frontend parcial)  
**Backend:** `apps/api/src/modules/checklist/` ✅  
**Páginas a criar/completar:** `apps/web/src/pages/checklist/`

### Funcionalidades

**Execução de Checklist (dentro da OS)**
- Componente `<ChecklistExecucao />` embutido na `OsDetalhePage.tsx`
- Lista de itens agrupados por categoria com status semáforo (botões OK / ATENÇÃO / CRÍTICO com cores)
- Upload de fotos por item (múltiplas) → presigned URL via R2
- Campo de observação por item
- Botão "Finalizar Checklist" que POST `/api/v1/checklist/:osId/concluir`

**Configuração de Templates** (`/configuracoes/checklist`)
- DataGrid de templates existentes (ENTRADA, SAÍDA, DVI, INSPEÇÃO)
- Formulário de template: adicionar/remover/reordenar itens por categoria
- Tipo de item por linha: SEMAFORO / TEXTO / NUMERO / FOTO / ASSINATURA

**DVI Público** (`/dvi/:token`)
- Página pública sem autenticação Clerk
- Exibe resultado do checklist com fotos e status semáforo
- Campo de assinatura digital (canvas) do cliente
- Botão de aprovação de orçamento → POST `/api/v1/dvi/:token/aprovar`

### Critério de aceite
- DEVE funcionar offline-first para o checklist de execução (mecânico em área sem sinal)
- DEVE exibir progresso (X de Y itens preenchidos)
- DEVE bloquear finalização se itens obrigatórios estiverem sem resposta

---

## FE-002 — MOD-09 Pesquisa de Veículo

**Depende de:** MOD-01 Veículos  
**Backend:** `apps/api/src/modules/pesquisa/` + `apps/api/src/jobs/pesquisa-veiculo.job.ts` ✅  
**Páginas:** `apps/web/src/pages/pesquisa/`

### Funcionalidades

**Página de Pesquisa** (`/pesquisa`)
- Input de placa com máscara (ABC1234 / ABC1D23)
- Botão "Pesquisar" → POST `/api/v1/veiculos/:id/pesquisar` → recebe `{ jobId }`
- Polling de status em `GET /api/v1/jobs/:jobId/status` a cada 2s
- Estado: pesquisando (spinner) → resultado → erro

**Resultado da Pesquisa**
- Card com dados do veículo: marca, modelo, ano, motor, potência, câmbio
- Tabela FIPE com histórico de preços
- Plano de revisão por KM (tabela: KM → serviços)
- Tabela de torque de apertos por componente
- Óleo recomendado + capacidade em litros
- Botão "Salvar nos dados do veículo" (atualiza `dadosTecnicos` do veículo)

**Integração com VeiculoDetalhePage**
- Se `dadosTecnicos` populado: exibir aba "Dados Técnicos" com as informações
- Se não populado: exibir botão "Pesquisar dados do veículo" com link para `/pesquisa`

### Critério de aceite
- DEVE funcionar com a placa nos dois formatos (padrão e Mercosul)
- DEVE exibir estado de erro claro quando a placa não for encontrada ou job falhar
- DEVE cachear resultado — não repetir pesquisa se `dadosTecnicos` já populado e frescos (< 30 dias)

---

## FE-003 — MOD-10 Diagnóstico IA

**Depende de:** MOD-05 OS, MOD-09 Pesquisa Veículo  
**Backend:** `apps/api/src/modules/diagnostico/` ✅  
**Localização:** aba dentro da `OsDetalhePage.tsx`

### Funcionalidades

**Interface de Chat** (dentro da OS, aba "Diagnóstico")
- Contexto automático: dados do veículo, histórico de OS, dadosTecnicos
- Input de DTCs: campo de texto com chips (ex: P0300, P0171) — multiple
- Input de sintomas: textarea livre
- Upload de fotos (falhas visíveis, scanner, etc.)
- Histórico de mensagens com scroll (`role: user / assistant`)
- Streaming de resposta via SSE (texto aparece token a token)
- Botão "Nova conversa" para limpar contexto

**Componentes**
```
<DiagnosticoChat osId={osId} veiculoId={veiculoId} />
<DtcInput value={dtcs} onChange={setDtcs} />
<MensagemDiagnostico role="user" | "assistant" content={...} />
```

### Critério de aceite
- DEVE incluir dados do veículo no contexto automaticamente (sem o usuário repetir)
- DEVE exibir indicador de "digitando..." enquanto a IA responde (SSE ativo)
- DEVE persistir histórico no banco (DiagnosticoIa.historico)
- DEVE respeitar o rate limit por tenant (exibir mensagem amigável quando atingido)

---

## FE-004 — MOD-08 Relatórios

**Backend:** `apps/api/src/modules/relatorios/` ✅  
**Páginas:** `apps/web/src/pages/relatorios/`

### Funcionalidades

**Estrutura** (`/relatorios`)
- Sidebar ou tabs de tipo: Financeiro | Produtividade | Estoque | CRM
- Seletor de período: Hoje / Esta semana / Este mês / Personalizado (DatePicker)
- Botões de exportação: PDF e CSV

**Relatório Financeiro**
- Total faturado (peças vs mão de obra), ticket médio, total de OS
- Gráfico de linha: receita por dia (Recharts `<LineChart />`)
- Tabela: OS concluídas com valor e técnico

**Relatório de Produtividade**
- Por técnico: quantidade de OS, receita gerada, tempo médio
- Gráfico de barras comparativo (Recharts `<BarChart />`)

**Relatório de Estoque**
- Itens com giro alto / baixo, itens abaixo do mínimo
- Custo médio histórico por produto

**Relatório de CRM**
- Clientes inativos (> N dias sem OS)
- Serviços mais frequentes
- Histórico por veículo

### Critério de aceite
- DEVE aplicar o fix do BUG-004 (aceitar YYYY-MM-DD no date picker)
- DEVE exportar PDF via `@react-pdf/renderer` client-side
- DEVE exportar CSV via download direto do link da API

---

## FE-005 — Portal do Cliente

**Backend:** `apps/api/src/modules/portal/` ✅  
**Localização:** rota pública `/portal/:token` (fora do layout autenticado)

### Funcionalidades
- Página pública (sem sidebar, sem Clerk)
- Resolve tenant via token da OS (JWT interno)
- Status da OS em tempo real (polling a cada 30s)
- Lista de itens da OS com preços (agrupados por grupo)
- Botão "Aprovar orçamento" com confirmação e assinatura digital
- Link para o DVI (se houver checklist)
- Timeline de status da OS (criada → em execução → pronta → entregue)

### Critério de aceite
- DEVE funcionar em mobile (oficina envia o link por WhatsApp)
- NÃO DEVE exibir dados de outros clientes do mesmo tenant
- DEVE ter layout responsivo com MUI sem o sidebar da aplicação principal

---

## FE-006 — Geração de PDF da OS

**Depende de:** OsDetalhePage funcionando  
**Backend:** `apps/api/src/modules/contrato/` ✅  
**Arquivo:** `apps/web/src/pdf/OsPdf.tsx` (criar)

### Funcionalidades
- Componente `<OsPdf />` com `@react-pdf/renderer`
- Layout fiel à OS de referência (`assets/os-exemplo.png`): logo da oficina, dados do cliente/veículo, grupos de itens, subtotais por grupo, total geral, desconto
- Botão "Imprimir / Download PDF" na `OsDetalhePage.tsx`
- Usar `PDFDownloadLink` ou `BlobProvider` do `@react-pdf/renderer`

### Critério de aceite
- DEVE gerar PDF client-side (sem chamada ao backend)
- DEVE incluir: número da OS, data, cliente, veículo (placa, marca, modelo, KM entrada), grupos de serviços com itens e preços, totais
- DEVE exibir logo da oficina se configurada em `Configuracao.logoUrl`
- NÃO DEVE usar dados calculados no frontend — usar os totais já calculados pela API

---

## FE-007 — Notificações In-App

**Backend:** `apps/api/src/modules/notificacoes/` ✅  
**Localização:** topbar + `apps/web/src/pages/notificacoes/`

### Funcionalidades
- Ícone de sino no topbar com badge de contagem de não lidas
- Polling `GET /api/v1/notificacoes?naoLidas=true` a cada 30s
- Dropdown com últimas 5 notificações ao clicar no sino
- Ação "Marcar como lida" por notificação
- Link "Ver todas" abrindo `/notificacoes`
- Página `/notificacoes`: histórico completo com filtro de lidas/não lidas

### Critério de aceite
- DEVE atualizar o badge sem recarregar a página
- DEVE marcar como lida ao clicar na notificação
- DEVE exibir ícone diferente por tipo de notificação (estoque, OS pronta, lembrete)

---

## FE-008 — Configurações da Oficina

**Backend:** `apps/api/src/modules/configuracoes/` ✅  
**Páginas:** `apps/web/src/pages/configuracoes/`

### Funcionalidades (tabs ou seções)

**Dados da Oficina**
- Nome, CNPJ, telefone, email, endereço
- Upload de logo (→ R2) com preview
- Valor hora padrão de mão de obra

**Integrações**
- WhatsApp token (campo + botão de teste de conexão)
- (futuro) NF-e configuração

**Usuários**
- DataGrid de usuários do tenant com role atual
- Formulário de convite: email + role
- Botão de desativar usuário

**Checklist** (atalho para `/configuracoes/checklist`)

### Critério de aceite
- DEVE restringir acesso a `owner` (dados + usuários) e `manager` (dados apenas)
- DEVE exibir erro de permissão (`403`) de forma amigável se role insuficiente
- DEVE validar CNPJ no frontend antes de submeter

---

## FE-009 — MOD-11 CRM

**Backend:** `apps/api/src/modules/crm/` ✅  
**Páginas:** `apps/web/src/pages/crm/`

### Funcionalidades

**Segmentação** (`/crm`)
- Lista de clientes inativos há mais de 30/60/90 dias (configurável)
- Lista de aniversariantes do mês
- Lista por frequência de visita
- Seleção múltipla para envio em massa

**Lembretes Automáticos**
- Configuração de gatilhos: por KM (ex: a cada 10.000 KM), por tempo (ex: a cada 6 meses), por serviço (ex: troca de óleo)
- Template de mensagem WhatsApp editável por gatilho
- Histórico de lembretes enviados

**Histórico de Interações**
- Timeline por cliente com todas as interações (WhatsApp enviado, OS aberta, aprovação recebida)

### Critério de aceite
- DEVE permitir envio manual de mensagem WhatsApp para cliente selecionado
- DEVE exibir status do envio (enviado / falhou / pendente)
- DEVE usar componente `<ClienteSearch />` para busca de cliente individual
