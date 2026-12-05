import type { PrismaClient, Prisma } from '@prisma/client';
import { cacheGet, cacheSet } from '../../lib/redis.js';
import { BusinessRuleError } from '../../lib/errors.js';
import { dashboardCacheKey } from './dashboard.cache.js';
import type { GerencialQuery } from './dashboard.schema.js';

type PeriodoResolved = { de: Date; ate: Date; label: string; keyDe: string; keyAte: string; prevDe: Date; prevAte: Date };

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function resolvePeriodo(q: GerencialQuery): PeriodoResolved {
  const now = new Date();
  if (q.periodo === 'hoje') {
    const de = startOfDay(now);
    const ate = endOfDay(now);
    const prevDe = new Date(de.getTime() - 24 * 60 * 60 * 1000);
    const prevAte = new Date(ate.getTime() - 24 * 60 * 60 * 1000);
    return { de, ate, label: 'Hoje', keyDe: de.toISOString(), keyAte: ate.toISOString(), prevDe, prevAte };
  }

  if (q.periodo === 'semana') {
    const de = startOfDay(now);
    de.setDate(de.getDate() - ((de.getDay() + 6) % 7)); // segunda-feira
    const ate = endOfDay(new Date(de.getTime() + 6 * 24 * 60 * 60 * 1000));
    const len = ate.getTime() - de.getTime();
    const prevAte = new Date(de.getTime() - 1);
    const prevDe = new Date(prevAte.getTime() - len);
    return { de, ate, label: 'Esta semana', keyDe: de.toISOString(), keyAte: ate.toISOString(), prevDe, prevAte };
  }

  if (q.periodo === 'mes') {
    const de = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    const ate = endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    const prevDe = startOfDay(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const prevAte = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0));
    return { de, ate, label: 'Este mês', keyDe: de.toISOString(), keyAte: ate.toISOString(), prevDe, prevAte };
  }

  // personalizado
  if (!q.de || !q.ate) throw new BusinessRuleError('Período personalizado requer de/ate');
  const de = new Date(q.de);
  const ate = new Date(q.ate);
  if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime()) || de > ate) throw new BusinessRuleError('Período inválido');
  const len = ate.getTime() - de.getTime();
  const prevAte = new Date(de.getTime() - 1);
  const prevDe = new Date(prevAte.getTime() - len);
  return { de, ate, label: 'Personalizado', keyDe: de.toISOString(), keyAte: ate.toISOString(), prevDe, prevAte };
}

function variacaoPercent(atual: number, anterior: number) {
  if (anterior === 0) return atual === 0 ? 0 : 100;
  return ((atual - anterior) / anterior) * 100;
}

export class DashboardService {
  constructor(private prisma: PrismaClient) {}

  async operacional(params: { tenantSchema: string; role: string; userId: string }) {
    // Pátio: tempo real (reutiliza join do spec via query raw)
    const patioRows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        codigo: string;
        nome: string;
        tipo: string;
        status: 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
        placa: string | null;
        modelo: string | null;
        cliente_nome: string | null;
        funcionario_nome: string | null;
        tempo_minutos: number | null;
      }>
    >`
      SELECT
        v.id,
        v.codigo,
        v.nome,
        v.tipo,
        CASE
          WHEN v.status = 'MANUTENCAO' THEN 'MANUTENCAO'
          WHEN a.id IS NOT NULL THEN 'OCUPADA'
          ELSE 'LIVRE'
        END AS status,
        ve.placa,
        ve.modelo,
        cl.nome as cliente_nome,
        f.nome as funcionario_nome,
        EXTRACT(EPOCH FROM (NOW() - a.inicio))/60 as tempo_minutos
      FROM vagas v
      LEFT JOIN alocacoes a ON a.vaga_id = v.id AND a.ativa = true
      LEFT JOIN ordens_servico os ON os.id = a.ordem_servico_id AND os.deleted_at IS NULL
      LEFT JOIN veiculos ve ON ve.id = os.veiculo_id AND ve.deleted_at IS NULL
      LEFT JOIN clientes cl ON cl.id = os.cliente_id AND cl.deleted_at IS NULL
      LEFT JOIN funcionarios f ON f.id = a.funcionario_id AND f.deleted_at IS NULL
      WHERE v.ativo = true AND v.deleted_at IS NULL
      ORDER BY v.codigo;
    `;

    const vagas = patioRows
      .map((r) => ({
        id: r.id,
        codigo: r.codigo,
        nome: r.nome,
        tipo: r.tipo,
        status: r.status,
        veiculo: r.placa && r.modelo ? { placa: r.placa, modelo: r.modelo } : undefined,
        cliente: r.cliente_nome ? { nome: r.cliente_nome } : undefined,
        funcionario: r.funcionario_nome ? { nome: r.funcionario_nome } : undefined,
        tempoMinutos: Number(r.tempo_minutos ?? 0),
        alertaLonga: Number(r.tempo_minutos ?? 0) > 72 * 60,
      }))
      .filter((v) => (params.role === 'mechanic' ? v.funcionario?.nome != null : true));

    const patio = {
      totalVagas: vagas.length,
      ocupadas: vagas.filter((v) => v.status === 'OCUPADA').length,
      livres: vagas.filter((v) => v.status === 'LIVRE').length,
      reservadas: vagas.filter((v) => v.status === 'RESERVADA').length,
      manutencao: vagas.filter((v) => v.status === 'MANUTENCAO').length,
      vagas,
    };

    // OS paradas (>24h sem updated_at) em execução / aguardando peça
    const osParadas = await this.prisma.$queryRaw<
      Array<{ id: string; numero: string; veiculo: string; horas_parada: number }>
    >`
      SELECT
        os.id,
        os.numero,
        CONCAT(ve.marca, ' ', ve.modelo, ' ', ve.placa) as veiculo,
        EXTRACT(EPOCH FROM (NOW() - os.updated_at))/3600 as horas_parada
      FROM ordens_servico os
      JOIN veiculos ve ON ve.id = os.veiculo_id AND ve.deleted_at IS NULL
      WHERE os.deleted_at IS NULL
        AND os.status IN ('EM_EXECUCAO','AGUARDANDO_PECA')
        AND os.updated_at < (NOW() - INTERVAL '24 hours')
      ORDER BY os.updated_at ASC
      LIMIT 10;
    `;

    const osCounts = await this.prisma.ordemServico.groupBy({
      by: ['status'],
      where:
        params.role === 'mechanic'
          ? {
              deletedAt: null,
              status: { in: ['ABERTA', 'AGUARDANDO_APROVACAO', 'APROVADA', 'EM_EXECUCAO', 'AGUARDANDO_PECA', 'PRONTA'] as any },
              itens: { some: { aprovado: true, funcionario: { usuario: { clerkId: params.userId } } } },
            }
          : { deletedAt: null },
      _count: { _all: true },
    });

    const countByStatus = new Map(osCounts.map((g) => [g.status, g._count._all]));
    const abertas = countByStatus.get('ABERTA' as any) ?? 0;
    const emExecucao = countByStatus.get('EM_EXECUCAO' as any) ?? 0;
    const aguardandoPeca = countByStatus.get('AGUARDANDO_PECA' as any) ?? 0;
    const prontas = countByStatus.get('PRONTA' as any) ?? 0;
    const totalAtivas = abertas + emExecucao + aguardandoPeca + prontas;

    // Estoque crítico
    const produtosCriticos = await this.prisma.produto.findMany({
      where: { deletedAt: null, ativo: true, estoque: { lte: this.prisma.produto.fields.estoqueMinimo as any } } as any,
      take: 10,
      orderBy: { nome: 'asc' },
      select: { id: true, nome: true, estoque: true, estoqueMinimo: true },
    });
    // Nota: comparação estoque<=estoqueMinimo em Prisma é limitada; fallback para filtrar em memória
    const criticosFiltered = (await this.prisma.produto.findMany({
      where: { deletedAt: null, ativo: true },
      select: { id: true, nome: true, estoque: true, estoqueMinimo: true },
    })).filter((p) => p.estoque.lte(p.estoqueMinimo));

    const estoque = {
      itensCriticos: criticosFiltered.length,
      produtos: criticosFiltered.slice(0, 10).map((p) => ({
        id: p.id,
        nome: p.nome,
        estoque: p.estoque.toNumber(),
        estoqueMinimo: p.estoqueMinimo.toNumber(),
      })),
    };

    // Técnicos (simplificado): total ativos e se estão alocados
    const tecnicosRows = await this.prisma.funcionario.findMany({
      where: { deletedAt: null, ativo: true },
      select: { id: true, nome: true, usuario: { select: { clerkId: true } }, alocacoes: { where: { ativa: true }, select: { ordemServicoId: true } } },
    });

    const tecnicosList = tecnicosRows
      .filter((f) => (params.role === 'mechanic' ? f.usuario?.clerkId === params.userId : true))
      .map((f) => ({
        id: f.id,
        nome: f.nome,
        osAtiva: f.alocacoes[0]?.ordemServicoId,
        status: f.alocacoes.length ? 'EM_SERVICO' : 'DISPONIVEL',
      }));

    const tecnicos = {
      total: tecnicosList.length,
      emServico: tecnicosList.filter((t) => t.status === 'EM_SERVICO').length,
      lista: tecnicosList,
    };

    return {
      patio,
      os: {
        abertas,
        emExecucao,
        aguardandoPeca,
        prontas,
        totalAtivas,
        osParadas: osParadas.map((o) => ({ id: o.id, numero: o.numero, veiculo: o.veiculo, horasParada: Number(o.horas_parada) })),
      },
      estoque,
      tecnicos,
    };
  }

  async alertas(params: { role: string; userId: string }) {
    const estoqueCritico = (await this.prisma.produto.findMany({
      where: { deletedAt: null, ativo: true },
      select: { id: true, nome: true, estoque: true, estoqueMinimo: true },
    })).filter((p) => p.estoque.lte(p.estoqueMinimo));

    const osParadas = await this.prisma.$queryRaw<
      Array<{ id: string; numero: string; horas_parada: number }>
    >`
      SELECT id, numero, EXTRACT(EPOCH FROM (NOW() - updated_at))/3600 as horas_parada
      FROM ordens_servico
      WHERE deleted_at IS NULL
        AND status IN ('EM_EXECUCAO','AGUARDANDO_PECA')
        AND updated_at < (NOW() - INTERVAL '24 hours')
      ORDER BY updated_at ASC
      LIMIT 20;
    `;

    const vagasLongas = await this.prisma.$queryRaw<
      Array<{ vaga_id: string; codigo: string; nome: string; tempo_minutos: number }>
    >`
      SELECT v.id as vaga_id, v.codigo, v.nome,
        EXTRACT(EPOCH FROM (NOW() - a.inicio))/60 as tempo_minutos
      FROM vagas v
      JOIN alocacoes a ON a.vaga_id = v.id AND a.ativa = true
      WHERE v.deleted_at IS NULL AND v.ativo = true
        AND a.inicio < (NOW() - INTERVAL '72 hours')
      ORDER BY a.inicio ASC
      LIMIT 20;
    `;

    return {
      data: {
        estoqueCritico: estoqueCritico.map((p) => ({
          type: 'ESTOQUE_CRITICO',
          severity: 'error',
          produtoId: p.id,
          descricao: `${p.nome} abaixo do mínimo (${p.estoque.toString()} <= ${p.estoqueMinimo.toString()})`,
          link: `/estoque`,
        })),
        osParada: osParadas.map((o) => ({
          type: 'OS_PARADA',
          severity: 'warning',
          osId: o.id,
          descricao: `OS ${o.numero} parada há ${Number(o.horas_parada).toFixed(1)}h`,
          link: `/os/${o.id}`,
        })),
        vagaLonga: vagasLongas.map((v) => ({
          type: 'VAGA_LONGA',
          severity: 'warning',
          vagaId: v.vaga_id,
          descricao: `Vaga ${v.codigo} ocupada há ${(Number(v.tempo_minutos) / 60).toFixed(1)}h`,
          link: `/patio`,
        })),
      },
    };
  }

  async gerencial(params: { tenantSchema: string; query: GerencialQuery }) {
    const periodo = resolvePeriodo(params.query);
    const key = dashboardCacheKey({ tenantSchema: params.tenantSchema, periodo: params.query.periodo, de: periodo.keyDe, ate: periodo.keyAte });

    const cached = await cacheGet<unknown>(key);
    if (cached) return cached;

    const de = periodo.de;
    const ate = periodo.ate;
    const prevDe = periodo.prevDe;
    const prevAte = periodo.prevAte;

    const sumPeriodo = async (from: Date, to: Date) => {
      const row = await this.prisma.ordemServico.aggregate({
        // Receita reconhecida em coalesce(faturadaEm, entregueEm).
        where: {
          deletedAt: null,
          status: { not: 'CANCELADA' },
          OR: [
            { faturadaEm: { gte: from, lte: to } },
            { faturadaEm: null, status: 'ENTREGUE', entregueEm: { gte: from, lte: to } },
          ],
        },
        _sum: { total: true, totalPecas: true, totalMaoObra: true },
        _count: { _all: true },
      });
      const total = row._sum.total?.toNumber() ?? 0;
      const pecas = row._sum.totalPecas?.toNumber() ?? 0;
      const maoObra = row._sum.totalMaoObra?.toNumber() ?? 0;
      const count = row._count._all ?? 0;
      return { total, pecas, maoObra, count };
    };

    const [cur, prev] = await Promise.all([sumPeriodo(de, ate), sumPeriodo(prevDe, prevAte)]);
    const faturamento = {
      total: cur.total,
      pecas: cur.pecas,
      maoObra: cur.maoObra,
      variacaoPercent: variacaoPercent(cur.total, prev.total),
    };

    const ticketAtual = cur.count ? cur.total / cur.count : 0;
    const ticketAnterior = prev.count ? prev.total / prev.count : 0;
    const ticketMedio = { valor: ticketAtual, variacaoPercent: variacaoPercent(ticketAtual, ticketAnterior) };

    const totalOsCur = await this.prisma.ordemServico.groupBy({
      by: ['status'],
      where: { deletedAt: null, createdAt: { gte: de, lte: ate } },
      _count: { _all: true },
    });
    const totalOsPrev = await this.prisma.ordemServico.groupBy({
      by: ['status'],
      where: { deletedAt: null, createdAt: { gte: prevDe, lte: prevAte } },
      _count: { _all: true },
    });
    const mapCount = (rows: typeof totalOsCur) => new Map(rows.map((r) => [r.status, r._count._all]));
    const curMap = mapCount(totalOsCur);
    const prevMap = mapCount(totalOsPrev);
    const concluidas = curMap.get('ENTREGUE' as any) ?? 0;
    const canceladas = curMap.get('CANCELADA' as any) ?? 0;
    const abertas = curMap.get('ABERTA' as any) ?? 0;
    const prevConcluidas = prevMap.get('ENTREGUE' as any) ?? 0;
    const prevCanceladas = prevMap.get('CANCELADA' as any) ?? 0;
    const prevAbertas = prevMap.get('ABERTA' as any) ?? 0;

    const totalOs = {
      concluidas,
      canceladas,
      abertas,
      variacaoPercent: variacaoPercent(concluidas, prevConcluidas),
    };

    // Receita por dia (CTE generate_series)
    const receitaPorDia = await this.prisma.$queryRaw<
      Array<{ dia: Date; pecas: Prisma.Decimal; mao_obra: Prisma.Decimal; total: Prisma.Decimal }>
    >`
      WITH dias AS (
        SELECT generate_series(${de}::date, ${ate}::date, '1 day'::interval)::date AS dia
      )
      SELECT
        d.dia,
        COALESCE(SUM(CASE WHEN i.tipo = 'PECA' THEN i.total ELSE 0 END), 0) AS pecas,
        COALESCE(SUM(CASE WHEN i.tipo = 'MAO_OBRA' THEN i.total ELSE 0 END), 0) AS mao_obra,
        COALESCE(SUM(i.total), 0) AS total
      FROM dias d
      LEFT JOIN ordens_servico os ON COALESCE(os.faturada_em, os.entregue_em)::date = d.dia
        AND (os.status = 'ENTREGUE' OR os.faturada_em IS NOT NULL)
        AND os.status <> 'CANCELADA' AND os.deleted_at IS NULL
      LEFT JOIN os_itens i ON i.ordem_servico_id = os.id AND i.aprovado
      GROUP BY d.dia
      ORDER BY d.dia;
    `;

    // Top serviços (CTE do spec)
    const topServicos = await this.prisma.$queryRaw<
      Array<{ nome: string; categoria: string; quantidade: bigint; receita: Prisma.Decimal }>
    >`
      SELECT
        ts.nome,
        ts.categoria,
        COUNT(i.id) AS quantidade,
        SUM(i.total) AS receita
      FROM os_itens i
      JOIN tipos_servico ts ON ts.id = i.tipo_servico_id
      JOIN ordens_servico os ON os.id = i.ordem_servico_id
      WHERE (os.status = 'ENTREGUE' OR os.faturada_em IS NOT NULL)
        AND os.status <> 'CANCELADA'
        AND COALESCE(os.faturada_em, os.entregue_em) BETWEEN ${de} AND ${ate}
        AND os.deleted_at IS NULL
        AND i.tipo = 'MAO_OBRA'
        AND i.aprovado
      GROUP BY ts.id, ts.nome, ts.categoria
      ORDER BY receita DESC
      LIMIT 10;
    `;

    // Por técnico (horas = sum(quantidade) em itens MAO_OBRA)
    const porTecnico = await this.prisma.$queryRaw<
      Array<{ nome: string; os_count: bigint; receita: Prisma.Decimal; horas_trabalhadas: Prisma.Decimal }>
    >`
      SELECT
        f.nome,
        COUNT(DISTINCT os.id) AS os_count,
        COALESCE(SUM(i.total), 0) AS receita,
        COALESCE(SUM(i.quantidade), 0) AS horas_trabalhadas
      FROM os_itens i
      JOIN funcionarios f ON f.id = i.funcionario_id
      JOIN ordens_servico os ON os.id = i.ordem_servico_id
      WHERE (os.status = 'ENTREGUE' OR os.faturada_em IS NOT NULL)
        AND os.status <> 'CANCELADA'
        AND COALESCE(os.faturada_em, os.entregue_em) BETWEEN ${de} AND ${ate}
        AND os.deleted_at IS NULL
        AND i.tipo = 'MAO_OBRA'
        AND i.aprovado
      GROUP BY f.id, f.nome
      ORDER BY receita DESC;
    `;

    const osConcluidasPorStatus = await this.prisma.ordemServico.groupBy({
      by: ['status'],
      where: { deletedAt: null, createdAt: { gte: de, lte: ate } },
      _count: { _all: true },
    });

    const payload = {
      periodo: { de: de.toISOString(), ate: ate.toISOString(), label: periodo.label },
      faturamento,
      ticketMedio,
      totalOs,
      receitaPorDia: receitaPorDia.map((r) => ({
        data: r.dia.toISOString().slice(0, 10),
        pecas: r.pecas.toNumber(),
        maoObra: r.mao_obra.toNumber(),
        total: r.total.toNumber(),
      })),
      topServicos: topServicos.map((r) => ({
        nome: r.nome,
        categoria: r.categoria,
        quantidade: Number(r.quantidade),
        receita: r.receita.toNumber(),
      })),
      porTecnico: porTecnico.map((r) => ({
        nome: r.nome,
        osCount: Number(r.os_count),
        receita: r.receita.toNumber(),
        horasTrabalhadas: r.horas_trabalhadas.toNumber(),
      })),
      osConcluidasPorStatus: osConcluidasPorStatus.map((s) => ({ status: String(s.status), count: s._count._all })),
    };

    await cacheSet(key, payload, 60);
    return payload;
  }
}

