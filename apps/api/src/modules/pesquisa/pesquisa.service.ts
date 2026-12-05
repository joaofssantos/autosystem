import type { PrismaClient, Prisma } from '@prisma/client';

import { NotFoundError } from '../../lib/errors.js';
import { CACHE_KEYS, cacheGet } from '../../lib/redis.js';
import { consultaPlacaJobIdPrefix, ensurePlacaUpper } from './pesquisa.utils.js';
import { pesquisaVeiculoQueue, type DadosTecnicos } from '../../jobs/pesquisa-veiculo.job.js';
import { consultarValor, type FipeValor } from '../../lib/fipe.js';
import { listarAnos, listarMarcas, listarModelos } from '../../lib/fipe.js';
import { env } from '../../lib/env.js';

export type ConsultarPlacaInput = {
  placa: string;
  veiculoId?: string;
  tenantSchema: string;
  userId: string;
};

export type StatusJobResult =
  | { status: 'pending' | 'processing'; progress: number }
  | { status: 'done'; progress: 100; dadosTecnicos: DadosTecnicos }
  | { status: 'error'; progress: number };

export type PartNumberResult = {
  origem: 'TENANT' | 'EXTERNA';
  produtoId?: string;
  partNumber?: string | null;
  nome: string;
  categoria?: string;
  estoque?: string;
  precoVenda?: string;
};

export class PesquisaService {
  constructor(private prisma: PrismaClient) {}

  async consultarPlaca(input: ConsultarPlacaInput) {
    const placa = ensurePlacaUpper(input.placa);
    const job = await pesquisaVeiculoQueue.add(
      'consultar-placa',
      { placa, veiculoId: input.veiculoId ?? null, tenantSchema: input.tenantSchema, userId: input.userId },
      { removeOnComplete: { age: 60 * 60 }, removeOnFail: { age: 60 * 60 } },
    );
    return { data: { jobId: job.id } };
  }

  /** Status de um job de pesquisa — só da própria oficina (ids sequenciais numa fila compartilhada). */
  async statusJob(jobId: string, tenantSchema: string): Promise<{ data: StatusJobResult }> {
    const id = String(jobId);
    const encontrado = await pesquisaVeiculoQueue.getJob(id);
    const job = encontrado && encontrado.data.tenantSchema === tenantSchema ? encontrado : undefined;

    if (!job) {
      // Compatibilidade: permite consultar via cache direto, usando jobId "placa:ABC1234"
      if (id.startsWith(consultaPlacaJobIdPrefix)) {
        const placa = id.slice(consultaPlacaJobIdPrefix.length);
        const cached = await cacheGet<DadosTecnicos>(CACHE_KEYS.veiculoByPlaca(placa));
        if (cached) return { data: { status: 'done', progress: 100, dadosTecnicos: cached } };
      }
      throw new NotFoundError('Job não encontrado');
    }

    const state = await job.getState();
    const progressRaw = job.progress;
    const progress = typeof progressRaw === 'number' ? progressRaw : Number(progressRaw);

    if (state === 'completed') {
      const rv = (job.returnvalue ?? null) as DadosTecnicos | null;
      if (!rv) {
        throw new NotFoundError('Resultado do job não encontrado');
      }
      return { data: { status: 'done', progress: 100, dadosTecnicos: rv } };
    }

    if (state === 'failed') {
      return { data: { status: 'error', progress: Number.isFinite(progress) ? progress : 0 } };
    }

    return { data: { status: state === 'active' ? 'processing' : 'pending', progress: Number.isFinite(progress) ? progress : 0 } };
  }

  async consultarFipe(params: { tipo: 'carros' | 'motos' | 'caminhoes'; marcaId: string; modeloId: string; anoId: string }) {
    const v: FipeValor = await consultarValor(params.marcaId, params.modeloId, params.anoId, params.tipo);
    return { data: v };
  }

  async listarMarcas(tipo: 'carros' | 'motos' | 'caminhoes') {
    const data = await listarMarcas(tipo);
    return { data };
  }

  async listarModelos(tipo: 'carros' | 'motos' | 'caminhoes', marcaId: string) {
    const data = await listarModelos(marcaId, tipo);
    return { data };
  }

  async listarAnos(tipo: 'carros' | 'motos' | 'caminhoes', marcaId: string, modeloId: string) {
    const data = await listarAnos(marcaId, modeloId, tipo);
    return { data };
  }

  async fichaTecnica(veiculoId: string, forcar: boolean) {
    const veiculo = await this.prisma.veiculo.findFirst({ where: { id: veiculoId, deletedAt: null } });
    if (!veiculo) throw new NotFoundError('Veículo não encontrado');

    if (veiculo.dadosTecnicos && !forcar) {
      return { data: veiculo.dadosTecnicos as unknown as DadosTecnicos };
    }

    // Se forcar, reconsulta via job e aguarda. Evita travar: apenas retorna o que houver (ou null).
    // (Frontend pode usar o fluxo assíncrono por placa quando necessário.)
    return { data: (veiculo.dadosTecnicos ?? null) as unknown as DadosTecnicos | null };
  }

  async planoRevisao(veiculoId: string) {
    const veiculo = await this.prisma.veiculo.findFirst({ where: { id: veiculoId, deletedAt: null }, select: { dadosTecnicos: true } });
    if (!veiculo) throw new NotFoundError('Veículo não encontrado');
    const dados = (veiculo.dadosTecnicos ?? null) as unknown as DadosTecnicos | null;
    return { data: dados?.planoRevisao ?? [] };
  }

  async torqueApertos(veiculoId: string) {
    const veiculo = await this.prisma.veiculo.findFirst({ where: { id: veiculoId, deletedAt: null }, select: { dadosTecnicos: true } });
    if (!veiculo) throw new NotFoundError('Veículo não encontrado');
    const dados = (veiculo.dadosTecnicos ?? null) as unknown as DadosTecnicos | null;
    return { data: dados?.torqueApertos ?? [] };
  }

  async buscarPartNumber(params: { q: string; marca?: string; modelo?: string; ano?: string }) {
    const q = params.q.trim();

    const produtos = await this.prisma.produto.findMany({
      where: {
        deletedAt: null,
        ativo: true,
        OR: [
          { nome: { contains: q, mode: 'insensitive' } },
          { partNumber: { contains: q, mode: 'insensitive' } },
          { codigo: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { id: true, partNumber: true, nome: true, categoria: true, estoque: true, precoVenda: true },
      take: 50,
    });

    const results: PartNumberResult[] = produtos.map((p) => ({
      origem: 'TENANT',
      produtoId: p.id,
      partNumber: p.partNumber,
      nome: p.nome,
      categoria: p.categoria,
      estoque: p.estoque.toString(),
      precoVenda: p.precoVenda.toString(),
    }));

    if (!env.TECDOC_API_KEY) {
      return { data: results };
    }

    // Integração TecDoc (opcional) — quando não houver, retornamos apenas o estoque do tenant.
    // Implementação real fica para quando houver contrato definido (MOD-09).
    // Mantemos a assinatura para o frontend já consumir o endpoint.
    const externa: PartNumberResult[] = [];
    return { data: [...results, ...externa] };
  }
}
