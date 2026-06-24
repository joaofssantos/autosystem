import { env } from './env.js';

export type WhatsappTipo = 'texto' | 'template' | 'documento';

export type WhatsappEnviarInput = {
  para: string;
  mensagem: string;
  tipo: WhatsappTipo;
};

function normalizePhone(para: string): string {
  return para.replace(/[^\d+]/g, '');
}

export class WhatsappService {
  async enviar(para: string, mensagem: string, tipo: WhatsappTipo): Promise<{ ok: true }> {
    const phone = normalizePhone(para);

    if (!env.WHATSAPP_API_KEY || !env.WHATSAPP_API_URL) {
      // eslint-disable-next-line no-console
      console.log(`[whatsapp] (noop) para=${phone} tipo=${tipo} mensagem=${mensagem}`);
      return { ok: true };
    }

    if ((env.WHATSAPP_PROVIDER ?? 'evolution') === 'evolution') {
      // Evolution API: implementação mínima por HTTP.
      // Rotas/formatos podem variar por instalação; manter simples e resiliente.
      const url = `${env.WHATSAPP_API_URL.replace(/\/$/, '')}/message/sendText`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.WHATSAPP_API_KEY,
        },
        body: JSON.stringify({ number: phone, textMessage: { text: mensagem } }),
      });
      if (!res.ok) {
        // eslint-disable-next-line no-console
        console.log(`[whatsapp] erro status=${res.status} para=${phone}`);
      }
      return { ok: true };
    }

    // Twilio etc (placeholder — contrato será detalhado futuramente)
    // eslint-disable-next-line no-console
    console.log(`[whatsapp] provider=twilio (noop) para=${phone} tipo=${tipo} mensagem=${mensagem}`);
    return { ok: true };
  }
}
