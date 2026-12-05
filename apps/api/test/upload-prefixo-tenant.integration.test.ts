import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

import { makeApi } from './helpers/api.js';

// Chaves de upload/assinatura do checklist ficam sob o prefixo da oficina (como o logo).
// "R2" é um servidor local que aceita qualquer PUT; nada sai da máquina.

const recebidos: string[] = [];
const r2 = http.createServer((req, res) => {
  recebidos.push(req.url ?? '');
  req.resume();
  req.on('end', () => res.writeHead(200).end());
});

let app: FastifyInstance;
const api = makeApi(() => app);

beforeAll(async () => {
  await new Promise<void>((r) => r2.listen(0, '127.0.0.1', r));
  Object.assign(process.env, {
    R2_ENDPOINT: `http://127.0.0.1:${(r2.address() as AddressInfo).port}`,
    R2_ACCESS_KEY: 'x',
    R2_SECRET_KEY: 'y',
    R2_BUCKET: 'balde',
    R2_PUBLIC_URL: 'http://files.invalid',
  });
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
  r2.close();
});

describe('chaves de armazenamento do checklist', () => {
  it('upload-url sob checklists/<tenant>/', async () => {
    const data = await api.call('/api/v1/checklist/upload-url', { filename: 'foto.png', contentType: 'image/png' });
    expect(data.fileUrl).toMatch(/^http:\/\/files\.invalid\/checklists\/public\/uploads\//);
    expect(data.presignedUrl).toContain('checklists/public/uploads/');
  });

  it('nome terminado em ponto não gera extensão vazia', async () => {
    const data = await api.call('/api/v1/checklist/upload-url', { filename: 'abc.', contentType: 'image/png' });
    expect(data.fileUrl).toMatch(/\.jpg$/);
  });

  it('assinatura sob checklists/<tenant>/', async () => {
    const { osId } = await api.criarOsVazia();
    const tpl = await api.call('/api/v1/checklist/templates', { nome: `Tpl ${Date.now()}`, tipo: 'ENTRADA' });
    const ck = await api.call(`/api/v1/os/${osId}/checklist`, { templateId: tpl.id, tipo: 'ENTRADA' });
    const salvo = await api.call(`/api/v1/os/${osId}/checklist/${ck.id}/assinar`, { assinaturaBase64: 'iVBORw0KGgo='.repeat(4) });
    expect(salvo.assinaturaUrl).toContain(`http://files.invalid/checklists/public/${ck.id}/assinaturas/`);
    expect(recebidos.some((u) => u.includes(`/checklists/public/${ck.id}/assinaturas/`))).toBe(true);
  });
});
