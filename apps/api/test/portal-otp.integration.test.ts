import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';

// Login do portal do cliente: pedir código → validar → JWT → usar o portal.
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

let app: FastifyInstance;
const api = makeApi(() => app);

function telefoneUnico() {
  return `119${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
}

async function pedirCodigo(telefone: string) {
  const res = await app.inject({ method: 'POST', url: '/api/v1/portal/auth/solicitar-otp', payload: { telefone } });
  expect(res.statusCode, res.payload).toBe(200);
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  const registro = await getPrismaClient('public').portalOtp.findFirstOrThrow({
    where: { telefone },
    orderBy: { createdAt: 'desc' },
  });
  return registro.otp;
}

const verificar = (telefone: string, otp: string) =>
  app.inject({ method: 'POST', url: '/api/v1/portal/auth/verificar-otp', payload: { telefone, otp } });

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('login do portal por OTP', () => {
  it('pedir código → validar → JWT abre o portal', async () => {
    const telefone = telefoneUnico();
    await api.criarCliente({ nome: `Portal ${sufixo()}`, whatsapp: telefone });
    const otp = await pedirCodigo(telefone);

    const res = await verificar(telefone, otp);
    expect(res.statusCode, res.payload).toBe(200);
    const { token } = json(res).data;

    const os = await app.inject({ method: 'GET', url: '/api/v1/portal/os', headers: { authorization: `Bearer ${token}` } });
    expect(os.statusCode, os.payload).toBe(200);

    // Código é de uso único.
    expect((await verificar(telefone, otp)).statusCode).toBe(422);
  });

  it('formato inválido é 400', async () => {
    for (const otp of ['12345', 'abcdef', '1234567', '\\dddddd']) {
      expect((await verificar('11999990000', otp)).statusCode, otp).toBe(400);
    }
  });

  it('depois de 5 códigos errados o telefone fica bloqueado (força bruta)', async () => {
    const telefone = telefoneUnico();
    await api.criarCliente({ nome: `Portal ${sufixo()}`, whatsapp: telefone });
    const otp = await pedirCodigo(telefone);
    const errado = otp === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) expect((await verificar(telefone, errado)).statusCode).toBe(422);
    const bloqueado = await verificar(telefone, otp);
    expect(bloqueado.statusCode).toBe(429);
    expect(json(bloqueado).error.message).toBe('Muitas tentativas, aguarde alguns minutos');
    // Pedir outro código não zera o contador.
    const novo = await pedirCodigo(telefone);
    expect((await verificar(telefone, novo)).statusCode).toBe(429);
    // O bloqueio sempre expira.
    const { redis } = await import('../src/lib/redis.js');
    const ttl = await redis.ttl(`portal:otp-tentativas:public:${telefone}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(600);
  });

  it('contador sem TTL (INCR e EXPIRE separados) não é possível: a primeira tentativa já nasce com TTL numa transação', async () => {
    const { redis } = await import('../src/lib/redis.js');
    const telefone = telefoneUnico();
    const chave = `portal:otp-tentativas:public:${telefone}`;
    // Simula o EXPIRE que não chegou (queda entre os dois comandos): o EXPIRE avulso falha.
    const espiao = vi.spyOn(redis, 'expire').mockRejectedValue(new Error('conexão caiu'));
    try {
      expect((await verificar(telefone, '000000')).statusCode).toBe(422);
      expect(await redis.ttl(chave)).toBeGreaterThan(0);
    } finally {
      espiao.mockRestore();
    }
  });
});
