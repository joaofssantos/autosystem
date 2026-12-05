import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';

// Isolamento real entre oficinas (j-20261205-bv): cada tenant lê e grava só no próprio schema —
// rotas, transações, SQL cru (FOR UPDATE, relatórios) e jobs. Usa dois schemas reais migrados aqui
// mesmo (o CI só migra o `public`).

// Token de teste "teste:<papel>:<schema>" vira o payload do Clerk (o login real fica fora do escopo).
vi.mock('@clerk/fastify', () => ({
  clerkClient: {
    async verifyToken(token: string) {
      const [prefixo, role, ...resto] = String(token).split(':');
      if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
      const schema = resto.join(':');
      return { sub: `teste-${role}-${schema}`, role, tenantSchema: schema, tenantId: schema };
    },
  },
}));

const T1 = 'tenant_iso_a';
const T2 = 'tenant_iso_b';

const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function urlDoSchema(schema: string) {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set('schema', schema);
  return url.toString();
}

function migrar(schema: string) {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API_DIR,
    env: { ...process.env, DATABASE_URL: urlDoSchema(schema) },
    stdio: 'pipe',
  });
}

let app: FastifyInstance;
// Conexão "de fora" (sem tenant): só para conferir onde os dados caíram, com nomes de schema qualificados.
let admin: PrismaClient;
const api1 = makeApi(() => app, { authorization: `Bearer teste:owner:${T1}` });
const api2 = makeApi(() => app, { authorization: `Bearer teste:owner:${T2}` });
const custoFixo: Record<string, string> = {};

async function contar(schema: string, tabela: string, where: string, ...params: unknown[]) {
  const rows = await admin.$queryRawUnsafe<Array<{ n: bigint }>>(
    `SELECT count(*)::bigint AS n FROM "${schema}"."${tabela}" WHERE ${where}`,
    ...params,
  );
  return Number(rows[0]!.n);
}

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  admin = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();

  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  for (const schema of [T1, T2]) {
    await seedFinanceiroPadrao(getPrismaClient(schema), 'teste');
  }
  for (const [schema, api] of [[T1, api1], [T2, api2]] as const) {
    const categorias = (await api.get('/api/v1/financeiro/categorias')).data;
    custoFixo[schema] = categorias.find((c: { titulo: string }) => c.titulo === 'Custo fixo').id;
  }
}, 120000);

afterAll(async () => {
  await admin?.$disconnect();
  await app?.close();
});

describe('cliente Prisma do tenant', () => {
  it('a conexão do tenant enxerga o próprio schema (current_schema)', async () => {
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    for (const schema of [T1, T2]) {
      const rows = await getPrismaClient(schema).$queryRaw<Array<{ s: string }>>`SELECT current_schema() AS s`;
      expect(rows[0]!.s).toBe(schema);
    }
  });

  it('schema inválido é recusado (cliente e rota)', async () => {
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    for (const ruim of ['t2"; drop schema public cascade; --', 'T2', '', 'pg_catalog', 'information_schema', 'a-b', 'x'.repeat(64)]) {
      expect(() => getPrismaClient(ruim), ruim).toThrow();
    }
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: 'Bearer teste:owner:t2"; drop schema public cascade; --' },
    });
    expect([401, 403]).toContain(res.statusCode);
  });
});

describe('dados de um tenant não aparecem no outro', () => {
  it('clientes', async () => {
    const nome = `Isolado ${sufixo()}`;
    const c = await api1.criarCliente({ nome });

    expect((await api1.get(`/api/v1/clientes?search=${encodeURIComponent(nome)}`)).data).toHaveLength(1);
    expect((await api2.get(`/api/v1/clientes?search=${encodeURIComponent(nome)}`)).data).toHaveLength(0);
    expect((await api2.raw('GET', `/api/v1/clientes/${c.id}`)).statusCode).toBe(404);

    expect(await contar(T1, 'clientes', 'id = $1', c.id)).toBe(1);
    expect(await contar(T2, 'clientes', 'id = $1', c.id)).toBe(0);
    expect(await contar('public', 'clientes', 'id = $1', c.id)).toBe(0);
  });

  it('OS e contas a receber', async () => {
    const { osId } = await api1.criarOsDe(600);
    await api1.entregar(osId);
    const credito = await api1.formaCredito();
    const pagamento = await api1.call(`/api/v1/os/${osId}/pagamentos`, {
      formaPagamentoId: credito.id,
      valor: 600,
      parcelas: 2,
      efetuadoEm: hoje(),
    });
    const tituloId = pagamento.titulos[0].id as string;

    expect((await api2.raw('GET', `/api/v1/os/${osId}`)).statusCode).toBe(404);
    expect((await api2.raw('GET', `/api/v1/os/${osId}/pagamentos`)).statusCode).toBe(404);
    const titulos2 = (await api2.get(`/api/v1/financeiro/titulos?ordemServicoId=${osId}`)).data;
    expect(titulos2).toHaveLength(0);
    expect((await api2.raw('POST', `/api/v1/financeiro/titulos/${tituloId}/baixas`, {})).statusCode).toBe(404);

    expect(await contar(T1, 'ordens_servico', 'id = $1', osId)).toBe(1);
    expect(await contar(T2, 'ordens_servico', 'id = $1', osId)).toBe(0);
    expect(await contar('public', 'ordens_servico', 'id = $1', osId)).toBe(0);
    expect(await contar(T1, 'titulos_receber', 'ordem_servico_id = $1', osId)).toBe(2);
    expect(await contar('public', 'titulos_receber', 'ordem_servico_id = $1', osId)).toBe(0);
  });

  it('contas a pagar', async () => {
    const r = await api1.call('/api/v1/financeiro/despesas', {
      descricao: `Aluguel ${sufixo()}`,
      categoriaId: custoFixo[T1],
      valor: 100,
      dataCompetencia: hoje(),
      vencimento: hoje(),
      modo: 'AVISTA',
    });
    const tituloId = r.titulos[0].id as string;

    expect((await api2.raw('GET', `/api/v1/financeiro/titulos-pagar/${tituloId}`)).statusCode).toBe(404);
    expect((await api2.raw('POST', `/api/v1/financeiro/titulos-pagar/${tituloId}/baixas`, {})).statusCode).toBe(404);
    // Categoria de outro tenant não existe aqui.
    const cruzado = await api2.raw('POST', '/api/v1/financeiro/despesas', {
      descricao: `Cruzado ${sufixo()}`,
      categoriaId: custoFixo[T1],
      valor: 10,
      dataCompetencia: hoje(),
      vencimento: hoje(),
      modo: 'AVISTA',
    });
    expect(cruzado.statusCode).toBe(422);
    // Cada tenant tem as próprias categorias.
    expect(custoFixo[T1]).not.toBe(custoFixo[T2]);

    expect(await contar(T1, 'titulos_pagar', 'id = $1', tituloId)).toBe(1);
    expect(await contar('public', 'titulos_pagar', 'id = $1', tituloId)).toBe(0);
  });

  it('relatórios (SQL cru) só somam o próprio tenant', async () => {
    const { osId } = await api1.criarOsDe(777);
    await api1.entregar(osId);
    // `ate` único por chamada para não pegar o cache de relatórios.
    const relatorio = async (api: typeof api1) =>
      (
        await api.get(
          `/api/v1/relatorios/financeiro?de=${addDias(hoje(), -1)}&ate=${encodeURIComponent(new Date(Date.now() + 86400000 + Math.random() * 1000).toISOString())}`,
        )
      ).data;

    const [r1, r2] = [await relatorio(api1), await relatorio(api2)];
    const esperado = async (schema: string) => {
      const rows = await admin.$queryRawUnsafe<Array<{ total: string }>>(
        `SELECT COALESCE(SUM(total), 0)::text AS total FROM "${schema}".ordens_servico
         WHERE (status = 'ENTREGUE' OR faturada_em IS NOT NULL) AND status <> 'CANCELADA'
           AND COALESCE(faturada_em, entregue_em) >= now() - interval '3 days' AND deleted_at IS NULL`,
      );
      return Number(rows[0]!.total);
    };
    expect(Number(r1.faturamentoTotal)).toBe(await esperado(T1));
    expect(Number(r2.faturamentoTotal)).toBe(await esperado(T2));
    expect(Number(r1.faturamentoTotal)).toBeGreaterThanOrEqual(777);
  });
});

describe('concorrência e travas', () => {
  it('lançamentos concorrentes de t2 caem só em t2 (enquanto t1 também lança)', async () => {
    const marca = `Conc ${sufixo()}`;
    const lancar = (api: typeof api1, schema: string, i: number) =>
      api.raw('POST', '/api/v1/financeiro/despesas', {
        descricao: `${marca} ${schema} ${i}`,
        categoriaId: custoFixo[schema],
        valor: 30,
        dataCompetencia: hoje(),
        vencimento: hoje(),
        modo: 'PARCELADO',
        parcelas: 3,
      });
    const respostas = await Promise.all(
      Array.from({ length: 12 }, (_, i) => [lancar(api1, T1, i), lancar(api2, T2, i)]).flat(),
    );
    for (const r of respostas) expect(r.statusCode, r.payload).toBe(200);

    const like = `${marca} ${T2} %`;
    expect(await contar(T2, 'titulos_pagar', 'descricao LIKE $1', like)).toBe(36);
    expect(await contar(T1, 'titulos_pagar', 'descricao LIKE $1', like)).toBe(0);
    expect(await contar('public', 'titulos_pagar', 'descricao LIKE $1', like)).toBe(0);
    expect(await contar(T1, 'titulos_pagar', 'descricao LIKE $1', `${marca} ${T1} %`)).toBe(36);
  });

  it('FOR UPDATE trava a linha no schema do tenant', async () => {
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    const r = await api2.call('/api/v1/financeiro/despesas', {
      descricao: `Trava ${sufixo()}`,
      categoriaId: custoFixo[T2],
      valor: 50,
      dataCompetencia: hoje(),
      vencimento: hoje(),
      modo: 'AVISTA',
    });
    const id = r.titulos[0].id as string;
    const p2 = getPrismaClient(T2);
    const p1 = getPrismaClient(T1);

    // Em t1 a linha não existe: o FOR UPDATE não encontra nada (não pode "achar" a de t2).
    const em1 = await p1.$transaction((tx) => tx.$queryRaw<unknown[]>`SELECT id FROM titulos_pagar WHERE id = ${id} FOR UPDATE`);
    expect(em1).toHaveLength(0);

    let liberar!: () => void;
    const segurando = new Promise<void>((res) => (liberar = res));
    let travou!: () => void;
    const travada = new Promise<void>((res) => (travou = res));
    const dono = p2.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<unknown[]>`SELECT id FROM titulos_pagar WHERE id = ${id} FOR UPDATE`;
        expect(rows).toHaveLength(1);
        travou();
        await segurando;
      },
      { timeout: 15000 },
    );
    await travada;
    try {
      // Outra transação do mesmo tenant não consegue a trava enquanto a primeira segura a linha.
      await expect(
        p2.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL lock_timeout = '300ms'`;
          await tx.$queryRaw`SELECT id FROM titulos_pagar WHERE id = ${id} FOR UPDATE`;
        }),
      ).rejects.toThrow(/lock/i);
    } finally {
      liberar();
      await dono;
    }
  });
});

describe('jobs iteram todos os tenants', () => {
  it('descobre os schemas de tenant migrados', async () => {
    const { listarSchemasTenant } = await import('../src/lib/prisma-tenant.js');
    const schemas = await listarSchemasTenant();
    expect(schemas).toEqual(expect.arrayContaining([T1, T2]));
    expect(schemas.every((s) => !s.startsWith('pg_') && s !== 'information_schema')).toBe(true);
  });

  it('recorrência gera nos dois tenants; falha num não impede o outro', async () => {
    const { processarRecorrencias } = await import('../src/jobs/recorrencia-despesas.job.js');
    const ids: Record<string, string> = {};
    for (const [schema, api] of [[T1, api1], [T2, api2]] as const) {
      const r = await api.call('/api/v1/financeiro/despesas', {
        descricao: `Rec ${sufixo()}`,
        categoriaId: custoFixo[schema],
        valor: 20,
        dataCompetencia: hoje(),
        vencimento: hoje(),
        modo: 'RECORRENTE',
        intervalo: 'MENSAL',
      });
      ids[schema] = r.id;
    }
    const antes = {
      [T1]: await contar(T1, 'titulos_pagar', 'lancamento_id = $1', ids[T1]),
      [T2]: await contar(T2, 'titulos_pagar', 'lancamento_id = $1', ids[T2]),
    };

    // Um schema "tenant" quebrado (sem as tabelas) entre os dois: o erro fica nele.
    const quebrado = `tenant_iso_quebrado`;
    await admin.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${quebrado}"`);
    const resultado = await processarRecorrencias({
      schemas: [T1, quebrado, T2],
      dataHoje: addDias(hoje(), 120),
    });

    expect(resultado.falhas.map((f) => f.schema)).toEqual([quebrado]);
    expect(resultado.ok.map((o) => o.schema)).toEqual([T1, T2]);
    expect(await contar(T1, 'titulos_pagar', 'lancamento_id = $1', ids[T1])).toBeGreaterThan(antes[T1]!);
    expect(await contar(T2, 'titulos_pagar', 'lancamento_id = $1', ids[T2])).toBeGreaterThan(antes[T2]!);
  });
});

// B2 (rodada 2): os ids de job do BullMQ são sequenciais — o status de um job de outra oficina não
// pode ser lido (404, como se não existisse), e o export financeiro exige permissão financeira.
describe('status de jobs não vaza entre oficinas', () => {
  const comPapel = (role: string, schema: string) =>
    makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });

  it('exportação de relatório: outra oficina recebe 404; papel sem permissão financeira recebe 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/relatorios/exportar',
      headers: { authorization: `Bearer teste:owner:${T1}` },
      payload: { tipo: 'financeiro', filtros: { dataInicio: addDias(hoje(), -30), dataFim: hoje() } },
    });
    expect(res.statusCode, res.payload).toBe(200);
    const jobId = json(res).data.jobId as string;
    const url = `/api/v1/relatorios/exportar/${jobId}`;

    const outra = await comPapel('owner', T2).raw('GET', url);
    expect(outra.statusCode, outra.payload).toBe(404);

    const recepcao = await comPapel('receptionist', T1).raw('GET', url);
    expect(recepcao.statusCode, recepcao.payload).toBe(403);

    const dono = await api1.raw('GET', url);
    expect(dono.statusCode, dono.payload).toBe(200);
  });

  it('pesquisa de placa: outra oficina recebe 404 no status do job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/pesquisa/placa',
      headers: { authorization: `Bearer teste:owner:${T1}` },
      payload: { placa: 'ABC1D23' },
    });
    expect(res.statusCode, res.payload).toBe(202);
    const jobId = json(res).data.jobId as string;
    const url = `/api/v1/pesquisa/placa/${jobId}/status`;

    const outra = await api2.raw('GET', url);
    expect(outra.statusCode, outra.payload).toBe(404);

    const dono = await api1.raw('GET', url);
    expect(dono.statusCode, dono.payload).toBe(200);
  });
});

// Sanidade do helper: o tenant de dev (dev-token) continua funcionando.
describe('dev local', () => {
  it('dev-token segue no DEV_TENANT_SCHEMA', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/clientes', headers: { authorization: 'Bearer dev-token' } });
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data).toBeDefined();
  });
});
