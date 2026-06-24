# Relatório de QA Visual — oficina-saas
Data: 2026-05-07
Ambiente: development
Playwright: 1.59.1
Browser: Chromium (playwright chromium v1217)

## Setup executado
- Instalação: `@playwright/test` em `apps/web` + `npx playwright install chromium --with-deps`.
- Base URL usada no run: `PW_BASE_URL=http://localhost:5174` (porque `:5173` estava ocupada no momento do teste).
- Relatório HTML gerado em: `apps/web/playwright-report/`.
- Observação: não foi capturado screenshot do HTML report nesta execução (o comando `show-report` abre um servidor/GUI local).

## Resumo
- Total de testes: 50
- Passou: 24 ✅
- Falhou: 26 ❌
- Pulados: 0 ⏭️

## Resultado por Arquivo

### 01-layout.spec.ts
| Teste | Status | Observação |
|---|---|---|
| sidebar exibe todos os itens de menu | ❌ | Falha por *strict mode* em `getByText()` (texto aparece em mais de um lugar); menu aparentemente renderiza corretamente. |
| navegação entre páginas funciona | ❌ | Clique/URL não sincronizou (provável seletor frágil). |
| topbar exibe nome da oficina | ✅ | Header renderiza. |
| página 404 para rota inexistente | ❌ | Texto esperado não foi encontrado (provável copy/404 diferente). |
| sidebar colapsa em tela pequena | ✅ | Screenshot gerado. |

### 02-clientes.spec.ts
| Teste | Status | Observação |
|---|---|---|
| exibe lista de clientes com DataGrid | ✅ | DataGrid renderiza. |
| abre formulário de novo cliente | ❌ | Não encontrou ação que navegue para `/clientes/novo` (UI atual parece não ter botão “+ Novo Cliente”). |
| cria cliente PF com sucesso | ❌ | Depende do fluxo de navegação para `/clientes/novo` / botão salvar. |
| valida campos obrigatórios no formulário | ❌ | Depende de `/clientes/novo`. |
| busca filtra clientes em tempo real | ❌ | Timeouts ao localizar input (placeholder/texto pode diferir). |
| exibe estado vazio quando não há clientes | ❌ | Timeouts ao localizar estado vazio/texto. |
| abre detalhe do cliente ao clicar | ❌ | Timeouts/click não abriu detalhe. |
| confirma antes de excluir cliente | ❌ | Não encontrou botão de delete por linha (ações podem estar em menu/ícone sem label). |

### 03-veiculos.spec.ts
| Teste | Status | Observação |
|---|---|---|
| lista veículos com placa em destaque | ✅ | Screenshot gerado. |
| campo placa aceita apenas formato válido | ❌ | Provável ausência de `/veiculos/novo` implementado ou validação/labels diferentes. |
| placa é convertida para maiúsculas automaticamente | ❌ | Idem acima. |
| ClienteSearch autocomplete funciona | ❌ | Idem acima (Autocomplete não encontrado / rota indisponível). |

### 04-funcionarios.spec.ts
| Teste | Status | Observação |
|---|---|---|
| lista funcionários com DataGrid | ❌ | Rota `/funcionarios` não respondeu como esperado (timeout). |
| abre formulário de novo funcionário | ❌ | Ação/rota `/funcionarios/novo` não encontrada. |
| chips de especialidades aparecem no formulário | ❌ | Depende de `/funcionarios/novo`. |

### 05-estoque.spec.ts
| Teste | Status | Observação |
|---|---|---|
| exibe badge de alerta em produtos abaixo do mínimo | ❌ | Timeout/elemento não encontrado (badge pode não existir na UI atual). |
| filtro \"apenas alertas\" funciona | ✅ | Interação não quebrou; screenshot gerado quando o controle existia. |
| abre dialog de movimentação | ❌ | Timeout/controle não encontrado (botão pode ter label diferente). |
| tabs de estoque navegam corretamente | ✅ | Tabs encontradas e navegáveis. |

### 06-os.spec.ts
| Teste | Status | Observação |
|---|---|---|
| lista OS com filtro por status | ✅ | Screenshot gerado. |
| wizard de nova OS — etapa 1 exige cliente | ❌ | Timeout ao encontrar botão/validação (UI do wizard pode diferir). |
| wizard de nova OS — navega pelas 3 etapas | ✅ | Screenshot da etapa 1 gerado; fluxo segue “quando possível”. |
| página de detalhe da OS exibe número e status | ❌ | Timeout ao clicar/abrir detalhe via primeira linha do DataGrid. |
| adicionar item abre dialog com toggle PEÇA/MÃO DE OBRA | ❌ | Depende de abrir detalhe com sucesso. |
| resumo financeiro exibe totais | ❌ | Depende de abrir detalhe com sucesso. |

### 07-patio.spec.ts
| Teste | Status | Observação |
|---|---|---|
| painel do pátio exibe vagas com cores corretas | ✅ | Screenshot gerado. |
| indicador de última atualização está visível | ✅ | Texto encontrado. |
| tab de gestão de vagas exibe DataGrid | ✅ | Tab/DataGrid encontrados. |

### 08-dashboard.spec.ts
| Teste | Status | Observação |
|---|---|---|
| dashboard operacional carrega sem erro | ✅ | Screenshot gerado. |
| KPI cards estão visíveis | ✅ | KPI encontrado por fallback de texto. |
| toggle operacional/gerencial funciona | ✅ | Seletor encontrado (quando presente). |
| gráfico de receita por dia renderiza | ✅ | `recharts` SVG presente (quando gerencial existe). |

### 09-formularios.spec.ts
| Teste | Status | Observação |
|---|---|---|
| Snackbar de sucesso aparece após criar registro (fornecedor) | ❌ | `/fornecedores/novo` ou feedback não encontrado (rota/página pode não existir). |
| ConfirmDialog aparece antes de excluir | ❌ | Ação de delete não encontrada/sem label acessível. |
| loading skeleton aparece durante carregamento | ❌ | Skeleton não apareceu (possível ausência de skeleton real / seletor diferente). |
| mensagem de erro aparece quando API falha | ❌ | UI pode não exibir alert padrão ou rota interceptada não bateu com requests. |

### 10-responsivo.spec.ts
| Teste | Status | Observação |
|---|---|---|
| 9 cenários (3 telas × 3 páginas) | ✅ | Todos os screenshots responsivos foram gerados e sem overflow horizontal no teste do dashboard. |

## Screenshots Geradas
Arquivos criados em `apps/web/e2e/screenshots/` (amostra):
- `apps/web/e2e/screenshots/dashboard-operacional.png`
- `apps/web/e2e/screenshots/patio-board.png`
- `apps/web/e2e/screenshots/os-lista.png`
- `apps/web/e2e/screenshots/os-wizard-etapa1.png`
- `apps/web/e2e/screenshots/responsivo-dashboard-mobile.png`
- `apps/web/e2e/screenshots/responsivo-dashboard-tablet.png`
- `apps/web/e2e/screenshots/responsivo-dashboard-desktop.png`

Falhas também geraram screenshots automaticamente em `apps/web/test-results/**/test-failed-1.png`.

## Bugs Visuais Encontrados (observados via falhas)

### 🔴 Bloqueadores
1. **[VIS-001] Ação “Novo Cliente” ausente na lista de clientes**
   - Arquivo: `apps/web/e2e/02-clientes.spec.ts`
   - Teste: “abre formulário de novo cliente”
   - Evidência: erro de URL permanecendo em `/clientes` (sem navegação para `/clientes/novo`)
   - Impacto: impede fluxo básico de cadastro via UI.

2. **[VIS-002] Várias rotas de cadastros parecem indisponíveis/incompletas (veículos/funcionários/fornecedores)**
   - Arquivos: `apps/web/e2e/03-veiculos.spec.ts`, `apps/web/e2e/04-funcionarios.spec.ts`, `apps/web/e2e/09-formularios.spec.ts`
   - Sintoma: timeouts recorrentes ao navegar/achar campos.
   - Impacto: impede execução do fluxo completo de cadastros apenas pela UI.

### 🟡 Importantes
3. **[VIS-003] Seletores por texto geram flakiness (strict mode)**
   - Arquivo: `apps/web/e2e/01-layout.spec.ts`
   - Exemplo: `getByText('Dashboard')` encontra múltiplos nós (menu + heading).
   - Sugestão: padronizar `data-testid` para sidebar/topbar e ações em DataGrid.

4. **[VIS-004] Estados de feedback (Snackbar/ConfirmDialog/Skeleton/ErrorState) não são detectáveis por acessibilidade**
   - Arquivo: `apps/web/e2e/09-formularios.spec.ts`
   - Sintoma: ações sem `aria-label`/texto ou componentes ausentes em certas páginas.

## Observações de Responsividade
- Mobile (375px): sidebar colapsada e screenshots geradas; sem overflow horizontal no dashboard (assert passou).
- Tablet (768px): render ok nas páginas smoke (dashboard/os/clientes/novo).
- Desktop (1440px): render ok nas páginas smoke.

## Como reproduzir
No diretório `apps/web`:
- `PW_BASE_URL=http://localhost:5174 npx playwright test`
- `npx playwright show-report` (abre o HTML report localmente)
