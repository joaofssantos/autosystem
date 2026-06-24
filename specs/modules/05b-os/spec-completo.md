
---
 
# MOD-05b — Contrato de Prestação de Serviço
 
> **Dependências:** MOD-05 (OS)
> **Bloqueado por:** MOD-05
> **Implementar junto ou imediatamente após MOD-05 Frontend**
 
---
 
## spec.md — Regras de Negócio
 
### Contrato
- Gerado a partir de uma OS existente
- Template padrão configurável em MOD-00 (Configurações)
- Permite edição antes de finalizar (rich text simples)
- Gerado em PDF com @react-pdf/renderer
- Assinatura digital do cliente (mesmo canvas do MOD-06)
- URL do PDF e assinatura salvos na OS (campos adicionais)
### Campos do template padrão
```
CONTRATO DE PRESTAÇÃO DE SERVIÇOS AUTOMOTIVOS
 
Contratante: {cliente_nome} — CPF/CNPJ: {cliente_documento}
Contratado:  {oficina_nome} — CNPJ: {oficina_cnpj}
 
Veículo: {veiculo_marca} {veiculo_modelo} {veiculo_ano}
Placa: {veiculo_placa} | KM Entrada: {km_entrada}
 
Serviços contratados:
{lista_servicos}
 
Valor total: R$ {total}
Forma de pagamento: {forma_pagamento}
 
Garantia: {dias_garantia} dias para peças e serviços executados.
 
{texto_garantia_custom}
 
Observações: {observacoes}
 
Data: {data_abertura}
 
_______________________    _______________________
{oficina_nome}             {cliente_nome}
```
 
### Variáveis disponíveis
Todas as variáveis `{campo}` são substituídas automaticamente pelos dados da OS e da Configuracao antes de exibir para edição.
 
### Fluxo
1. Mecânico/recepcionista clica "Gerar Contrato" na OS
2. Sistema preenche template com dados da OS
3. Tela de edição permite ajustes livres
4. Cliente assina digitalmente (canvas)
5. PDF gerado com texto + assinatura
6. URL salva na OS
### Modelo de dados (adicionar à OS)
 
```prisma
// Adicionar campos ao model OrdemServico
contratoTexto    String?   @map("contrato_texto")    // texto editado
contratoUrl      String?   @map("contrato_url")      // PDF no R2
contratoAssinado Boolean   @default(false) @map("contrato_assinado")
contratoAssinadoEm DateTime? @map("contrato_assinado_em")
```
 
---
 
## api.md — Rotas
 
```
GET  /api/v1/os/:osId/contrato
  → { texto, contratoUrl, assinado, assinadoEm }
 
POST /api/v1/os/:osId/contrato/gerar
  → preenche template com dados da OS → { texto }
 
PUT  /api/v1/os/:osId/contrato
  { texto }
  → salva texto editado
 
POST /api/v1/os/:osId/contrato/assinar
  { assinaturaBase64 }
  → gera PDF (texto + assinatura) → upload R2 → { contratoUrl }
 
POST /api/v1/os/:osId/contrato/enviar-whatsapp
  → envia PDF do contrato via WhatsApp para o cliente
```
 
### Service
 
```typescript
export class ContratoService {
  constructor(private prisma: PrismaClient) {}
 
  async gerarTexto(osId: string): Promise<string> {
    const os = await this.prisma.ordemServico.findUnique({
      where: { id: osId },
      include: {
        cliente: true,
        veiculo: true,
        itens: true,
        grupos: true,
      }
    });
    const config = await this.prisma.configuracao.findFirst();
 
    // Buscar template das configurações ou usar padrão
    const template = config?.msgOrcamento ?? TEMPLATE_PADRAO;
 
    // Substituir variáveis
    const listaServicos = os!.itens
      .map(i => `• ${i.descricao} — R$ ${i.total}`)
      .join('\n');
 
    return template
      .replace('{cliente_nome}', os!.cliente.nome)
      .replace('{cliente_documento}', os!.cliente.documento ?? '')
      .replace('{oficina_nome}', config?.nomeOficina ?? '')
      .replace('{oficina_cnpj}', config?.cnpj ?? '')
      .replace('{veiculo_marca}', os!.veiculo.marca)
      .replace('{veiculo_modelo}', os!.veiculo.modelo)
      .replace('{veiculo_ano}', String(os!.veiculo.ano))
      .replace('{veiculo_placa}', os!.veiculo.placa)
      .replace('{km_entrada}', String(os!.kmEntrada))
      .replace('{lista_servicos}', listaServicos)
      .replace('{total}', os!.total.toString())
      .replace('{dias_garantia}', String(config?.diasGarantia ?? 90))
      .replace('{texto_garantia_custom}', config?.textoGarantia ?? '')
      .replace('{observacoes}', os!.observacoes ?? '')
      .replace('{data_abertura}', new Date(os!.createdAt).toLocaleDateString('pt-BR'));
  }
}
```
 
---
 
## ui.md — Interface
 
### Fluxo na OsDetalhePage
 
Botão **"Gerar Contrato"** no header da OS abre `ContratoPage`.
 
### Página
 
**`/os/:osId/contrato`**
 
Layout:
- Área de edição (textarea ou contenteditable com fonte monoespaço)
- Preview do PDF à direita (se tela grande) ou tab separada
- Área de assinatura abaixo do texto
- Botões: "Salvar rascunho", "Gerar PDF", "Enviar por WhatsApp"
### Componentes
 
**`<ContratoEditor />`** — textarea grande com fonte de contrato, altura auto
**`<AssinaturaCanvas />`** — reutilizar do MOD-06
**`<ContratoPdfPreview />`** — @react-pdf/renderer renderizado inline
**`<ContratoStatusBadge />`** — badge: Rascunho / Assinado + data
 
---
 
## Instrução para o agente
 
```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/05b-contrato/spec-completo.md
 
Dependências prontas: MOD-05 (OS) e MOD-06 (AssinaturaCanvas).
 
Tarefa: Implementar MOD-05b completo.
Ordem:
1. Adicionar campos contrato* ao model OrdemServico + migration
2. ContratoService com gerarTexto(), salvarTexto(), assinar(), enviarWhatsapp()
3. Rotas Fastify
4. useContrato() hook
5. ContratoPage com editor + AssinaturaCanvas (reutilizar MOD-06) + PDF preview
 
Reutilizar AssinaturaCanvas do MOD-06 — não reimplementar.
Reutilizar @react-pdf/renderer já instalado para gerar o PDF do contrato.
Executar checklist GLOBAL_SKILL ao finalizar.
```
 
---
 