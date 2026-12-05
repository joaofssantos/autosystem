import type { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer';

import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import { uploadObject } from '../../lib/r2.js';
import { WhatsappService } from '../../lib/whatsapp.js';

const TEMPLATE_PADRAO = `CONTRATO DE PRESTAÇÃO DE SERVIÇOS AUTOMOTIVOS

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
`;

function toPtBrDate(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(value);
}

function substitute(template: string, vars: Record<string, string>) {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (_all, key: string) => vars[key] ?? '');
}

async function gerarPdfContrato(params: { texto: string; assinaturaBase64: string }) {
  const assinaturaImg = params.assinaturaBase64.startsWith('data:')
    ? params.assinaturaBase64
    : `data:image/png;base64,${params.assinaturaBase64}`;

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: Arial, sans-serif; padding: 32px; }
      pre { white-space: pre-wrap; font-size: 12px; line-height: 1.35; }
      .sig { margin-top: 18px; }
      .sig img { max-width: 320px; border: 1px solid #ddd; border-radius: 6px; }
    </style>
  </head>
  <body>
    <pre>${escapeHtml(params.texto)}</pre>
    <div class="sig">
      <div><strong>Assinatura do cliente</strong></div>
      <img src="${assinaturaImg}" alt="Assinatura" />
    </div>
  </body>
</html>`;

  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', right: '12mm', bottom: '16mm', left: '12mm' },
    });
    return new Uint8Array(pdf);
  } finally {
    await browser.close();
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export class ContratoService {
  constructor(
    private prisma: PrismaClient,
    private tenantSchema: string,
  ) {}

  async buscar(osId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      select: {
        id: true,
        numero: true,
        contratoTexto: true,
        contratoUrl: true,
        contratoAssinado: true,
        contratoAssinadoEm: true,
      },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    return {
      data: {
        osId: os.id,
        numero: os.numero,
        texto: os.contratoTexto ?? '',
        contratoUrl: os.contratoUrl,
        assinado: os.contratoAssinado,
        assinadoEm: os.contratoAssinadoEm?.toISOString() ?? null,
      },
    };
  }

  async gerarTexto(osId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      include: {
        cliente: true,
        veiculo: true,
        itens: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    const config = await this.prisma.configuracao.findFirst();

    // Observação: hoje não existe um campo dedicado ao template do contrato.
    // Usamos `msgOrcamento` como fonte configurável temporária; caso vazio, fallback no template padrão.
    const template = (config?.msgOrcamento && config.msgOrcamento.trim().length > 0 ? config.msgOrcamento : null) ?? TEMPLATE_PADRAO;

    const listaServicos = os.itens.length
      ? os.itens.map((i) => (i.aprovado ? `• ${i.descricao} — R$ ${i.total.toString()}` : `• ${i.descricao} (não aprovado)`)).join('\n')
      : '• (sem itens)';

    const vars: Record<string, string> = {
      cliente_nome: os.cliente.nome,
      cliente_documento: os.cliente.documento ?? '',
      oficina_nome: config?.nomeOficina ?? '',
      oficina_cnpj: config?.cnpj ?? '',
      veiculo_marca: os.veiculo.marca,
      veiculo_modelo: os.veiculo.modelo,
      veiculo_ano: String(os.veiculo.ano),
      veiculo_placa: os.veiculo.placa,
      km_entrada: String(os.kmEntrada),
      lista_servicos: listaServicos,
      total: os.total.toString(),
      forma_pagamento: '',
      dias_garantia: String(config?.diasGarantia ?? 90),
      texto_garantia_custom: config?.textoGarantia ?? '',
      observacoes: os.observacoes ?? '',
      data_abertura: toPtBrDate(os.createdAt),
    };

    const texto = substitute(template, vars);
    return { data: { texto } };
  }

  async salvarTexto(osId: string, texto: string, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      select: { id: true, contratoAssinado: true },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.contratoAssinado) throw new BusinessRuleError('Contrato já está assinado e não pode ser editado');

    const updated = await this.prisma.ordemServico.update({
      where: { id: osId },
      data: { contratoTexto: texto, updatedBy: userId },
      select: { id: true, contratoTexto: true },
    });

    return { data: { osId: updated.id, texto: updated.contratoTexto ?? '' }, message: 'Contrato salvo' };
  }

  async assinar(osId: string, assinaturaBase64: string, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      include: { cliente: true },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.contratoAssinado) throw new BusinessRuleError('Contrato já está assinado');

    const texto = os.contratoTexto?.trim() ? os.contratoTexto : (await this.gerarTexto(osId)).data.texto;
    const pdf = await gerarPdfContrato({ texto, assinaturaBase64 });

    const key = `${this.tenantSchema}/os/${osId}/contrato-${Date.now()}.pdf`;
    const uploaded = await uploadObject({ key, contentType: 'application/pdf', body: pdf });

    const now = new Date();
    const updated = await this.prisma.ordemServico.update({
      where: { id: osId },
      data: {
        contratoTexto: texto,
        contratoUrl: uploaded.fileUrl,
        contratoAssinado: true,
        contratoAssinadoEm: now,
        updatedBy: userId,
      },
      select: { id: true, contratoUrl: true, contratoAssinadoEm: true },
    });

    return {
      data: {
        osId: updated.id,
        contratoUrl: updated.contratoUrl,
        assinadoEm: updated.contratoAssinadoEm?.toISOString() ?? null,
      },
      message: 'Contrato assinado',
    };
  }

  async enviarWhatsapp(osId: string, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      include: { cliente: true },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (!os.contratoUrl) throw new BusinessRuleError('Contrato ainda não foi assinado (PDF indisponível)');

    const para = os.cliente.whatsapp ?? os.cliente.telefone ?? '';
    if (!para) throw new BusinessRuleError('Cliente não possui WhatsApp/telefone cadastrado');

    const whatsapp = new WhatsappService();
    await whatsapp.enviar(para, `Contrato da OS ${os.numero}: ${os.contratoUrl}`, 'texto');

    await this.prisma.ordemServico.update({
      where: { id: osId },
      data: { updatedBy: userId },
      select: { id: true },
    });

    return { data: { ok: true }, message: 'Contrato enviado via WhatsApp' };
  }
}

