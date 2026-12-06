import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { FastifyInstance } from 'fastify';

// Helpers compartilhados pelos testes de integração do financeiro (specs/financeiro-minimo).
// Tudo via app.inject contra o Fastify real; dados com sufixo aleatório (banco compartilhado).

export const AUTH = { authorization: 'Bearer dev-token' };

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export function json<T = any>(res: { payload: string }): T {
  return JSON.parse(res.payload) as T;
}

export function sufixo() {
  return randomUUID().slice(0, 8);
}

export function placaUnica() {
  const hex = randomUUID().replace(/-/g, '');
  const letter = (i: number) => String.fromCharCode(65 + (parseInt(hex[i], 16) % 26));
  const digit = (i: number) => String(parseInt(hex[i], 16) % 10);
  return `${letter(0)}${letter(1)}${letter(2)}${digit(3)}${letter(4)}${digit(5)}${digit(6)}`;
}

/** Data de hoje (calendário) no fuso da oficina — mesma regra da API (A6). */
export function hoje(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function addDias(data: string, dias: number): string {
  const d = new Date(`${data}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function makeApi(getApp: () => FastifyInstance, headers: Record<string, string> = AUTH) {
  async function raw(method: Method, url: string, payload?: unknown) {
    return getApp().inject({ method, url, headers, payload: payload as any });
  }

  async function ok(method: Method, url: string, payload?: unknown) {
    const res = await raw(method, url, payload);
    expect(res.statusCode, `${method} ${url} falhou: ${res.payload}`).toBe(200);
    return json(res);
  }

  async function call(url: string, payload: unknown, method: Method = 'POST') {
    return (await ok(method, url, payload)).data;
  }

  async function get(url: string) {
    return ok('GET', url);
  }

  async function criarCliente(extra: Record<string, unknown> = {}) {
    return call('/api/v1/clientes', { tipo: 'PF', nome: `Cliente fin ${sufixo()}`, ...extra });
  }

  async function criarVeiculo(clienteId: string) {
    return call('/api/v1/veiculos', { clienteId, placa: placaUnica(), marca: 'Fiat', modelo: 'Uno', ano: 2020 });
  }

  async function criarTipoServico() {
    return call('/api/v1/servicos', { nome: `Serviço fin ${sufixo()}`, categoria: 'OUTROS' });
  }

  async function criarOsVazia(clienteId?: string) {
    const cliente = clienteId ? { id: clienteId } : await criarCliente();
    const veiculo = await criarVeiculo(cliente.id);
    const os = await call('/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
    return { osId: os.id as string, clienteId: cliente.id as string, veiculoId: veiculo.id as string };
  }

  async function adicionarMaoObra(osId: string, valor: number, funcionarioId?: string) {
    const tipo = await criarTipoServico();
    return call(`/api/v1/os/${osId}/itens`, {
      tipo: 'MAO_OBRA',
      tipoServicoId: tipo.id,
      descricao: 'Mão de obra',
      quantidade: 1,
      precoUnitario: valor,
      ...(funcionarioId ? { funcionarioId } : {}),
    });
  }

  /** OS com um único item de mão de obra de `valor` (total = valor). */
  async function criarOsDe(valor: number, clienteId?: string) {
    const r = await criarOsVazia(clienteId);
    await adicionarMaoObra(r.osId, valor);
    return r;
  }

  async function buscarOs(osId: string) {
    return (await get(`/api/v1/os/${osId}`)).data;
  }

  async function transitar(osId: string, novoStatus: string, extra: Record<string, unknown> = {}) {
    return call(`/api/v1/os/${osId}/status`, { novoStatus, ...extra });
  }

  async function entregar(osId: string) {
    await transitar(osId, 'EM_EXECUCAO');
    await transitar(osId, 'PRONTA');
    return transitar(osId, 'ENTREGUE', { kmSaida: 1100 });
  }

  async function criarForma(extra: Record<string, unknown>) {
    return call('/api/v1/financeiro/formas-pagamento', {
      nome: `Forma ${sufixo()}`,
      tarifa: 0,
      ...extra,
    });
  }

  async function formaCredito() {
    return criarForma({
      tipo: 'CREDITO',
      maxParcelas: 12,
      diasPrimeiroVencimento: 30,
      intervaloDias: 30,
      baixaAutomatica: false,
    });
  }

  async function formaPix() {
    return criarForma({
      tipo: 'PIX',
      maxParcelas: 1,
      diasPrimeiroVencimento: 0,
      intervaloDias: 30,
      baixaAutomatica: true,
    });
  }

  async function pagamentosOs(osId: string) {
    return (await get(`/api/v1/os/${osId}/pagamentos`)).data;
  }

  return {
    raw,
    ok,
    call,
    get,
    criarCliente,
    criarVeiculo,
    criarTipoServico,
    criarOsVazia,
    adicionarMaoObra,
    criarOsDe,
    buscarOs,
    transitar,
    entregar,
    criarForma,
    formaCredito,
    formaPix,
    pagamentosOs,
  };
}
