import { generateKeyPairSync, createSign } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Token de sessão do Clerk verificado de verdade (`@clerk/backend`), assinado por um par de chaves
// gerado aqui. Nenhuma chave real do Clerk é usada.

const par = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const chave = par();
process.env.CLERK_JWT_KEY = chave.publicKey.export({ type: 'spki', format: 'pem' }).toString();
delete process.env.CLERK_SECRET_KEY;
process.env.CLERK_AUTHORIZED_PARTIES = 'https://app.oficina.test, https://outra.oficina.test';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

function token(claims: Record<string, unknown> = {}, privada = chave.privateKey) {
  const agora = Math.floor(Date.now() / 1000);
  const dados = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'ins_teste' })}.${b64({
    sub: 'user_teste',
    role: 'manager',
    tenantSchema: 'oficina_teste',
    tenantId: 't1',
    email: 'a@b.test',
    iat: agora - 5,
    nbf: agora - 5,
    exp: agora + 60,
    ...claims,
  })}`;
  return `${dados}.${createSign('RSA-SHA256').update(dados).sign(privada).toString('base64url')}`;
}

let app: FastifyInstance;

beforeAll(async () => {
  const { authMiddleware } = await import('../src/middleware/tenant.middleware.js');
  app = Fastify();
  app.get('/eu', { preHandler: [authMiddleware] }, async (req) => req.user);
});
afterAll(async () => {
  await app?.close();
});

const eu = (t: string) => app.inject({ method: 'GET', url: '/eu', headers: { authorization: `Bearer ${t}` } });

describe('authMiddleware com token do Clerk', () => {
  it('token válido vira req.user com os claims', async () => {
    const res = await eu(token());
    expect(res.statusCode, res.payload).toBe(200);
    expect(JSON.parse(res.payload)).toEqual({
      id: 'user_teste',
      role: 'manager',
      tenantSchema: 'oficina_teste',
      tenantId: 't1',
      email: 'a@b.test',
      verificado: true,
    });
  });

  it('assinatura de outra chave, token expirado e lixo → 401', async () => {
    const velho = Math.floor(Date.now() / 1000) - 3600;
    for (const t of [token({}, par().privateKey), token({ iat: velho, nbf: velho, exp: velho + 60 }), 'nao.e.jwt', 'x']) {
      const res = await eu(t);
      expect(res.statusCode, res.payload).toBe(401);
    }
  });

  it('CLERK_AUTHORIZED_PARTIES: só aceita azp da lista', async () => {
    expect((await eu(token({ azp: 'https://outra.oficina.test' }))).statusCode).toBe(200);
    expect((await eu(token({ azp: 'https://intruso.test' }))).statusCode).toBe(401);
  });
});
