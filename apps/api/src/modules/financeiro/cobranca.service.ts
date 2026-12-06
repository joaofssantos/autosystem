import type { Prisma, PrismaClient } from '@prisma/client';
import type { EnviarCobranca } from '@oficina/shared';

import { BusinessRuleError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { addDiasStr, dataSP, formatarDiaCobranca, montarMensagemCobranca, podeCobrarEm } from './cobranca.regras.js';
import { dec, deDate, paraDate } from './financeiro.money.js';

type Quem = { id: string; role: string };

export type ResumoInadimplencia = {
  clienteId: string;
  valor: Prisma.Decimal;
  parcelas: number;
  /** AAAA-MM-DD do título vencido mais antigo. */
  vencimento: string;
  origem: string[];
};

/**
 * Cobrança de inadimplentes por mensagem (W1-6). A "reivindicação" é a própria interação COBRANCA,
 * criada sob trava por cliente antes de enfileirar; o worker do WhatsApp reaproveita a linha (interacaoId).
 */
export class CobrancaService {
  constructor(private prisma: PrismaClient) {}

  /** Resumo do que está vencido (ABERTO, vencimento < hoje) por cliente ativo; opcionalmente de um só. */
  async resumos(hoje: string, clienteId?: string): Promise<Map<string, ResumoInadimplencia>> {
    const titulos = await this.prisma.tituloReceber.findMany({
      where: {
        situacao: 'ABERTO',
        vencimento: { lt: paraDate(hoje) },
        clienteId: clienteId ?? { not: null },
        cliente: { deletedAt: null },
      },
      select: {
        clienteId: true,
        valor: true,
        valorPago: true,
        vencimento: true,
        ordemServico: { select: { numero: true } },
        venda: { select: { numero: true } },
      },
      orderBy: { vencimento: 'asc' },
    });
    const mapa = new Map<string, ResumoInadimplencia>();
    for (const t of titulos) {
      const id = t.clienteId!;
      const r = mapa.get(id) ?? { clienteId: id, valor: dec(0), parcelas: 0, vencimento: deDate(t.vencimento), origem: [] };
      r.valor = r.valor.plus(t.valor).minus(t.valorPago);
      r.parcelas += 1;
      const codigo = t.ordemServico?.numero ?? t.venda?.numero;
      if (codigo && !r.origem.includes(codigo)) r.origem.push(codigo);
      mapa.set(id, r);
    }
    for (const [id, r] of mapa) if (!r.valor.gt(0)) mapa.delete(id);
    return mapa;
  }

  private async config() {
    return (await this.prisma.configuracaoCrm.findFirst()) ?? (await this.prisma.configuracaoCrm.create({ data: {} }));
  }

  /**
   * Cria a interação COBRANCA sob trava por cliente, respeitando o intervalo (a menos que `forcar`).
   * Devolve o id da interação, ou o dia da cobrança anterior quando ainda está dentro do intervalo.
   */
  private async reivindicar(
    clienteId: string,
    mensagem: string,
    diasEntre: number,
    agora: Date,
    forcar: boolean,
    createdBy?: string,
  ): Promise<{ interacaoId: string } | { bloqueadaEm: string }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobranca:${clienteId}`}))`;
      if (!forcar) {
        const ultima = await tx.interacaoCrm.findFirst({
          // Cobrança que falhou (ERRO) não conta: pode recobrar sem forçar.
          where: { clienteId, tipo: 'COBRANCA', status: { not: 'ERRO' } },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });
        const regra = podeCobrarEm(ultima ? dataSP(ultima.createdAt) : null, dataSP(agora), diasEntre);
        if (!regra.pode) return { bloqueadaEm: regra.enviadaEm };
      }
      const i = await tx.interacaoCrm.create({
        data: { clienteId, tipo: 'COBRANCA', canal: 'whatsapp', mensagem, status: 'ENVIADO', createdAt: agora, createdBy: createdBy ?? null },
        select: { id: true },
      });
      return { interacaoId: i.id };
    });
  }

  /** Enfileira no WhatsApp atual (noop sem chave); se a fila falhar, desfaz a reivindicação e propaga o erro. */
  private async enfileirar(
    cliente: { id: string; whatsapp: string },
    mensagem: string,
    interacaoId: string,
    tenantSchema: string,
    createdBy?: string,
  ) {
    try {
      const { whatsappQueue } = await import('../../jobs/whatsapp.job.js');
      await whatsappQueue.add('enviar', {
        tenantSchema,
        para: cliente.whatsapp,
        mensagem,
        tipo: 'texto',
        clienteId: cliente.id,
        interacaoTipo: 'COBRANCA',
        interacaoId,
        ...(createdBy ? { createdBy } : {}),
      });
    } catch (e) {
      await this.prisma.interacaoCrm.deleteMany({ where: { id: interacaoId } });
      throw e;
    }
  }

  async cobrar(clienteId: string, body: EnviarCobranca, quem: Quem, tenantSchema: string, agora: Date = new Date()) {
    const forcar = body.forcar === true;
    if (forcar && quem.role !== 'owner') throw new ForbiddenError('Só o dono pode forçar uma nova cobrança');
    const cliente = await this.prisma.cliente.findFirst({
      where: { id: clienteId, deletedAt: null },
      select: { id: true, nome: true, whatsapp: true },
    });
    if (!cliente) throw new NotFoundError('Cliente não encontrado');
    if (!cliente.whatsapp) throw new BusinessRuleError('Cliente sem WhatsApp cadastrado');
    const resumo = (await this.resumos(dataSP(agora), clienteId)).get(clienteId);
    if (!resumo) throw new BusinessRuleError('Cliente não está inadimplente');

    const config = await this.config();
    const mensagem = montarMensagemCobranca(config.mensagemCobranca, {
      nome: cliente.nome,
      valor: resumo.valor.toFixed(2),
      vencimento: resumo.vencimento,
      parcelas: resumo.parcelas,
      origem: resumo.origem,
    });
    const r = await this.reivindicar(clienteId, mensagem, config.diasEntreCobrancas, agora, forcar, quem.id);
    if ('bloqueadaEm' in r) throw new BusinessRuleError(`Cobrança já enviada em ${formatarDiaCobranca(r.bloqueadaEm).slice(0, 5)}`);
    await this.enfileirar({ id: cliente.id, whatsapp: cliente.whatsapp }, mensagem, r.interacaoId, tenantSchema, quem.id);
    return { data: { interacaoId: r.interacaoId, mensagem }, message: 'Cobrança enviada' };
  }

  /** Passo 4 do job de CRM: cobra, uma vez por intervalo, quem tem parcela vencida há ≥ N dias. */
  async cobrarAutomaticas(tenantSchema: string, agora: Date): Promise<number> {
    const config = await this.config();
    if (!config.cobrancaAutomatica) return 0;
    const hoje = dataSP(agora);
    const limite = addDiasStr(hoje, -config.diasAtrasoMinimo);
    const resumos = await this.resumos(hoje);
    if (resumos.size === 0) return 0;
    const clientes = await this.prisma.cliente.findMany({
      where: { id: { in: [...resumos.keys()] }, deletedAt: null, ativo: true, whatsapp: { not: null } },
      select: { id: true, nome: true, whatsapp: true },
    });
    let enviadas = 0;
    for (const c of clientes) {
      const resumo = resumos.get(c.id)!;
      if (resumo.vencimento > limite) continue; // nenhuma parcela vencida há N dias
      const mensagem = montarMensagemCobranca(config.mensagemCobranca, {
        nome: c.nome,
        valor: resumo.valor.toFixed(2),
        vencimento: resumo.vencimento,
        parcelas: resumo.parcelas,
        origem: resumo.origem,
      });
      const r = await this.reivindicar(c.id, mensagem, config.diasEntreCobrancas, agora, false);
      if ('bloqueadaEm' in r) continue;
      try {
        await this.enfileirar({ id: c.id, whatsapp: c.whatsapp! }, mensagem, r.interacaoId, tenantSchema);
        enviadas++;
      } catch {
        // reivindicação já desfeita em enfileirar(); tenta de novo na próxima rodada
      }
    }
    return enviadas;
  }
}
