import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carrega `.env` do workspace sem depender do CWD (ex: quando roda `npm run dev` na raiz).
const envPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.string().default('info'),

  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(3333),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  // Vazio conta como ausente: Number('') seria 0 e bloquearia todas as requisições.
  RATE_LIMIT_MAX: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(300),
  ),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  CLERK_SECRET_KEY: z.string().optional(),
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  // Chave pública PEM do Clerk: verifica o token sem rede (alternativa à CLERK_SECRET_KEY).
  CLERK_JWT_KEY: z.string().optional(),
  // Origens aceitas no claim `azp` do token (separadas por vírgula); vazio = não confere.
  CLERK_AUTHORIZED_PARTIES: z.string().optional(),

  R2_ENDPOINT: z.string().optional(),
  R2_ACCESS_KEY: z.string().optional(),
  R2_SECRET_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_URL: z.string().optional(),

  // MOD-09 — Pesquisa Veículo
  PLACA_API_URL: z.string().optional(),
  PLACA_API_KEY: z.string().optional(),
  TECDOC_API_KEY: z.string().optional(),

  // MOD-10 — Diagnóstico IA
  ANTHROPIC_API_KEY: z.string().min(1).optional(),

  // MOD-11 — WhatsApp + Portal
  WHATSAPP_PROVIDER: z.enum(['evolution', 'twilio']).optional(),
  WHATSAPP_API_URL: z.string().optional(),
  WHATSAPP_API_KEY: z.string().optional(),
  JWT_PORTAL_SECRET: z.string().min(1).optional(),
});

export const env = EnvSchema.parse(process.env);
