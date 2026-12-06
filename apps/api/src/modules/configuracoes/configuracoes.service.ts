import type { Prisma, PrismaClient } from '@prisma/client';

import { gerarPresignedUrl } from '../../lib/r2.js';

/** Campos de chave/token da Configuracao: só quem tem `config:segredos` (dono) os vê em claro (D-W29-2). */
export const CAMPOS_SEGREDOS = ['whatsappApiKey', 'placaApiKey'] as const;

/** `"••••1234"` (últimos 4) ou `null` se vazio; valor curto demais não revela nada. */
export function mascararSegredo(valor: string | null | undefined): string | null {
  if (!valor) return null;
  return valor.length > 4 ? `••••${valor.slice(-4)}` : '••••';
}

export function mascararSegredos<T extends Record<string, unknown>>(config: T): T {
  const saida: Record<string, unknown> = { ...config };
  for (const campo of CAMPOS_SEGREDOS) {
    if (campo in saida) saida[campo] = mascararSegredo(saida[campo] as string | null | undefined);
  }
  return saida as T;
}

export class ConfiguracaoService {
  constructor(private prisma: PrismaClient) {}

  async buscar() {
    const config = (await this.prisma.configuracao.findFirst()) ?? (await this.prisma.configuracao.create({ data: { nomeOficina: 'Oficina' } }));
    return { data: config };
  }

  async atualizar(data: Prisma.ConfiguracaoUpdateInput, userId: string) {
    const current = (await this.prisma.configuracao.findFirst()) ?? (await this.prisma.configuracao.create({ data: { nomeOficina: 'Oficina' } }));
    const updated = await this.prisma.configuracao.update({
      where: { id: current.id },
      data: { ...data, updatedBy: userId },
    });
    return { data: updated, message: 'Configurações atualizadas' };
  }

  async gerarUrlLogo(params: { tenantSchema: string; fileName: string; contentType: string }) {
    const safe = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = safe.includes('.') ? safe.split('.').pop() : 'png';
    const key = `logos/${params.tenantSchema}/logo-${Date.now()}.${ext ?? 'png'}`;
    const { presignedUrl, fileUrl } = await gerarPresignedUrl(key, params.contentType);
    return { data: { presignedUrl, fileUrl } };
  }

  async testarWhatsapp() {
    const config = await this.buscar();
    const c = config.data;
    if (!c.whatsappApiUrl || !c.whatsappApiKey || !c.whatsappNumero) {
      return { data: { ok: false, erro: 'WhatsApp não configurado' } };
    }

    const url = `${c.whatsappApiUrl.replace(/\/$/, '')}/message/sendText`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: c.whatsappApiKey },
        body: JSON.stringify({ number: c.whatsappNumero, textMessage: { text: 'Teste conexão outro-saas-automotivo' } }),
        signal: controller.signal,
      });
      if (!res.ok) return { data: { ok: false, erro: `Erro HTTP ${res.status}` } };
      return { data: { ok: true } };
    } catch (e) {
      return { data: { ok: false, erro: 'Falha ao conectar (timeout ou rede)' } };
    } finally {
      clearTimeout(t);
    }
  }
}
