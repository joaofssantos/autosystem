import type { PrismaClient } from '@prisma/client';

import { buildMeta } from '@oficina/shared';

export type SegmentoCliente = 'ativo' | 'em_risco' | 'inativo' | 'vip';

export type SegmentosCount = { ativos: number; emRisco: number; inativos: number; vip: number };

export type ListarClientesParams = {
  page: number;
  pageSize: number;
  search?: string;
  segmento?: SegmentoCliente;
};

export type ClienteCrmRow = {
  id: string;
  nome: string;
  whatsapp: string | null;
  segmento: SegmentoCliente;
  ultimaVisita: string | null;
  ultimoContato: string | null;
  kmEstimado: number | null;
};

export type EnviarMensagemInput = {
  clienteIds: string[];
  mensagem: string;
  tipo: 'texto' | 'os_pdf';
  userId: string;
  tenantSchema: string;
};

export type ListarInteracoesParams = {
  page: number;
  pageSize: number;
  clienteId?: string;
  tipo?: string;
  de?: string;
  ate?: string;
};

export type AtualizarConfigInput = {
  lembreteInatividade?: boolean;
  diasInatividade?: number;
  lembreteAniversario?: boolean;
  mensagemAniversario?: string;
  lembreteRevisao?: boolean;
  kmAntecedencia?: number;
  mensagemCobranca?: string;
  diasEntreCobrancas?: number;
  cobrancaAutomatica?: boolean;
  diasAtrasoMinimo?: number;
};

export class CrmService {
  constructor(private prisma: PrismaClient) {}

  async segmentos(): Promise<{ data: SegmentosCount }> {
    const now = new Date();
    const d90 = new Date(now.getTime() - 90 * 864e5).toISOString();
    const d180 = new Date(now.getTime() - 180 * 864e5).toISOString();

    const rows = await this.prisma.$queryRaw<Array<{ segmento: string; count: bigint }>>`
      WITH ultima_os AS (
        SELECT o.cliente_id, MAX(o.created_at) AS ultima
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL
        GROUP BY o.cliente_id
      ),
      receita_cliente AS (
        SELECT o.cliente_id, SUM(o.total) AS receita
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL AND o.status = 'ENTREGUE'
        GROUP BY o.cliente_id
      ),
      p80 AS (
        SELECT percentile_cont(0.8) WITHIN GROUP (ORDER BY COALESCE(r.receita, 0)) AS limiar
        FROM receita_cliente r
      ),
      base AS (
        SELECT c.id,
               u.ultima,
               COALESCE(r.receita, 0) AS receita,
               (SELECT limiar FROM p80) AS limiar_vip
        FROM clientes c
        LEFT JOIN ultima_os u ON u.cliente_id = c.id
        LEFT JOIN receita_cliente r ON r.cliente_id = c.id
        WHERE c.deleted_at IS NULL AND c.ativo = true
      ),
      seg AS (
        SELECT
          CASE
            WHEN receita > limiar_vip THEN 'vip'
            WHEN ultima IS NOT NULL AND ultima >= ${d90}::timestamptz THEN 'ativo'
            WHEN ultima IS NOT NULL AND ultima >= ${d180}::timestamptz THEN 'em_risco'
            ELSE 'inativo'
          END AS segmento
        FROM base
      )
      SELECT segmento, COUNT(*)::bigint AS count
      FROM seg
      GROUP BY segmento
    `;

    const out: SegmentosCount = { ativos: 0, emRisco: 0, inativos: 0, vip: 0 };
    for (const r of rows) {
      const n = Number(r.count);
      if (r.segmento === 'ativo') out.ativos = n;
      else if (r.segmento === 'em_risco') out.emRisco = n;
      else if (r.segmento === 'inativo') out.inativos = n;
      else if (r.segmento === 'vip') out.vip = n;
    }
    return { data: out };
  }

  async listarClientes(params: ListarClientesParams) {
    const take = params.pageSize;
    const skip = (params.page - 1) * params.pageSize;
    const now = new Date();
    const d90 = new Date(now.getTime() - 90 * 864e5).toISOString();
    const d180 = new Date(now.getTime() - 180 * 864e5).toISOString();

    const search = params.search?.trim() ?? '';
    const segmento = params.segmento ?? null;

    const rows = await this.prisma.$queryRaw<Array<ClienteCrmRow & { total_count: bigint }>>`
      WITH ultima_os AS (
        SELECT o.cliente_id, MAX(o.created_at) AS ultima
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL
        GROUP BY o.cliente_id
      ),
      receita_cliente AS (
        SELECT o.cliente_id, SUM(o.total) AS receita
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL AND o.status = 'ENTREGUE'
        GROUP BY o.cliente_id
      ),
      p80 AS (
        SELECT percentile_cont(0.8) WITHIN GROUP (ORDER BY COALESCE(r.receita, 0)) AS limiar
        FROM receita_cliente r
      ),
      ult_contato AS (
        SELECT i.cliente_id, MAX(i.created_at) AS ultimo_contato
        FROM interacoes_crm i
        GROUP BY i.cliente_id
      ),
      delivered AS (
        SELECT
          o.cliente_id,
          o.veiculo_id,
          o.km_saida,
          o.entregue_em,
          lag(o.km_saida) OVER (PARTITION BY o.veiculo_id ORDER BY o.entregue_em) AS prev_km,
          lag(o.entregue_em) OVER (PARTITION BY o.veiculo_id ORDER BY o.entregue_em) AS prev_entregue
        FROM ordens_servico o
        WHERE o.deleted_at IS NULL
          AND o.status = 'ENTREGUE'
          AND o.km_saida IS NOT NULL
          AND o.entregue_em IS NOT NULL
      ),
      latest_delivered AS (
        SELECT DISTINCT ON (cliente_id)
          cliente_id, veiculo_id, km_saida, entregue_em, prev_km, prev_entregue
        FROM delivered
        ORDER BY cliente_id, entregue_em DESC
      ),
      base AS (
        SELECT
          c.id,
          c.nome,
          c.whatsapp,
          u.ultima AS ultima_visita,
          uc.ultimo_contato,
          COALESCE(r.receita, 0) AS receita,
          (SELECT limiar FROM p80) AS limiar_vip,
          ld.km_saida,
          ld.entregue_em,
          ld.prev_km,
          ld.prev_entregue
        FROM clientes c
        LEFT JOIN ultima_os u ON u.cliente_id = c.id
        LEFT JOIN ult_contato uc ON uc.cliente_id = c.id
        LEFT JOIN receita_cliente r ON r.cliente_id = c.id
        LEFT JOIN latest_delivered ld ON ld.cliente_id = c.id
        WHERE c.deleted_at IS NULL AND c.ativo = true
          AND (${search} = '' OR c.nome ILIKE '%' || ${search} || '%' OR COALESCE(c.documento,'') ILIKE '%' || ${search} || '%')
      ),
      seg AS (
        SELECT
          *,
          CASE
            WHEN receita > limiar_vip THEN 'vip'
            WHEN ultima_visita IS NOT NULL AND ultima_visita >= ${d90}::timestamptz THEN 'ativo'
            WHEN ultima_visita IS NOT NULL AND ultima_visita >= ${d180}::timestamptz THEN 'em_risco'
            ELSE 'inativo'
          END AS segmento_calc,
          CASE
            WHEN km_saida IS NULL OR entregue_em IS NULL THEN NULL
            ELSE (
              km_saida::numeric
              + (
                EXTRACT(EPOCH FROM (NOW() - entregue_em)) / 86400.0
              ) * COALESCE(
                CASE
                  WHEN prev_km IS NULL OR prev_entregue IS NULL THEN NULL
                  ELSE GREATEST(
                    1,
                    (km_saida - prev_km) / GREATEST(1, (EXTRACT(EPOCH FROM (entregue_em - prev_entregue)) / 86400.0))
                  )
                END,
                10
              )
            )::numeric
          END AS km_estimado_calc
        FROM base
      ),
      filtered AS (
        SELECT
          id,
          nome,
          whatsapp,
          segmento_calc AS segmento,
          (CASE WHEN ultima_visita IS NULL THEN NULL ELSE to_char(ultima_visita, 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END) AS "ultimaVisita",
          (CASE WHEN ultimo_contato IS NULL THEN NULL ELSE to_char(ultimo_contato, 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END) AS "ultimoContato",
          (CASE WHEN km_estimado_calc IS NULL THEN NULL ELSE floor(km_estimado_calc)::int END) AS "kmEstimado"
        FROM seg
        WHERE (${segmento}::text IS NULL OR segmento_calc = ${segmento}::text)
      ),
      counted AS (
        SELECT *, COUNT(*) OVER()::bigint AS total_count
        FROM filtered
        ORDER BY nome ASC
        OFFSET ${skip} LIMIT ${take}
      )
      SELECT * FROM counted
    `;

    const total = rows[0] ? Number(rows[0].total_count) : 0;
    const data = rows.map(({ total_count: _tc, ...r }) => r);
    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async enviarMensagem(input: EnviarMensagemInput) {
    // Enfileira mensagens via whatsappQueue (job dedicado).
    const clientes = await this.prisma.cliente.findMany({
      where: { id: { in: input.clienteIds }, deletedAt: null, ativo: true },
      select: { id: true, whatsapp: true, nome: true },
    });

    const { whatsappQueue } = await import('../../jobs/whatsapp.job.js');
    for (const c of clientes) {
      if (!c.whatsapp) continue;
      await whatsappQueue.add('enviar', {
        tenantSchema: input.tenantSchema,
        para: c.whatsapp,
        mensagem: input.mensagem,
        tipo: 'texto',
        clienteId: c.id,
        interacaoTipo: 'MANUAL',
        createdBy: input.userId,
      });
    }

    return { data: { jobId: 'whatsapp' } };
  }

  async listarInteracoes(params: ListarInteracoesParams) {
    const take = params.pageSize;
    const skip = (params.page - 1) * params.pageSize;
    const where: Record<string, unknown> = {};
    if (params.clienteId) where.clienteId = params.clienteId;
    if (params.tipo) where.tipo = params.tipo;
    if (params.de || params.ate) {
      where.createdAt = {
        ...(params.de ? { gte: new Date(params.de) } : {}),
        ...(params.ate ? { lte: new Date(params.ate) } : {}),
      };
    }

    const [total, data] = await Promise.all([
      this.prisma.interacaoCrm.count({ where }),
      this.prisma.interacaoCrm.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarConfig() {
    const config = (await this.prisma.configuracaoCrm.findFirst()) ?? (await this.prisma.configuracaoCrm.create({ data: {} }));
    return { data: config };
  }

  async atualizarConfig(data: AtualizarConfigInput, userId: string) {
    const current = (await this.prisma.configuracaoCrm.findFirst()) ?? (await this.prisma.configuracaoCrm.create({ data: {} }));
    const updated = await this.prisma.configuracaoCrm.update({
      where: { id: current.id },
      data,
    });
    return { data: updated, message: 'Configurações atualizadas' };
  }
}
