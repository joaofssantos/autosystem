import { randomInt } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

import { BusinessRuleError, NotFoundError, TooManyRequestsError } from '../../lib/errors.js';
import { env } from '../../lib/env.js';
import { redis } from '../../lib/redis.js';
import { signJwt } from './portal.jwt.js';
import { OsService } from '../os/os.service.js';
import { NotificacaoService, buscarUsuariosPorRoles } from '../notificacoes/notificacoes.service.js';

// Com 6 dígitos e sem limite de tentativas o código seria adivinhável: 5 tentativas por telefone
// (por oficina) a cada 10 minutos. Pedir outro código não zera o contador; acertar zera.
// O contador vive no Redis, então o login do portal depende dele (sem Redis não há como limitar).
const OTP_MAX_TENTATIVAS = 5;
const OTP_JANELA_S = 10 * 60;

function normalizePhone(input: string): string {
  return input.replace(/[^\d+]/g, '');
}

function generateOtp(): string {
  return String(randomInt(100000, 1000000));
}

export class PortalService {
  constructor(private prisma: PrismaClient) {}

  async solicitarOtp(telefone: string, tenantSchema: string) {
    const tel = normalizePhone(telefone);
    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.prisma.portalOtp.create({
      data: { telefone: tel, otp, expiresAt, usado: false },
    });

    const { whatsappQueue } = await import('../../jobs/whatsapp.job.js');
    await whatsappQueue.add('enviar', {
      tenantSchema,
      para: tel,
      mensagem: `Seu código de acesso é: ${otp} (válido por 10 minutos)`,
      tipo: 'texto',
      interacaoTipo: 'MANUAL',
    });

    return { data: { ok: true } };
  }

  async verificarOtp(telefone: string, otp: string, tenantSchema: string) {
    const tel = normalizePhone(telefone);

    const chave = `portal:otp-tentativas:${tenantSchema}:${tel}`;
    // MULTI: o contador nunca fica sem TTL (um bloqueio sem expiração seria permanente).
    const resultado = await redis.multi().set(chave, 0, 'EX', OTP_JANELA_S, 'NX').incr(chave).exec();
    const [erro, tentativas] = resultado?.[1] ?? [new Error('Redis não executou a transação'), 0];
    if (erro) throw erro;
    if (Number(tentativas) > OTP_MAX_TENTATIVAS) {
      throw new TooManyRequestsError('Muitas tentativas, aguarde alguns minutos');
    }

    const record = await this.prisma.portalOtp.findFirst({
      where: { telefone: tel, otp, usado: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) throw new BusinessRuleError('OTP inválido ou expirado');

    await this.prisma.portalOtp.update({ where: { id: record.id }, data: { usado: true } });
    await redis.del(chave);

    const cliente = await this.prisma.cliente.findFirst({
      where: {
        deletedAt: null,
        ativo: true,
        OR: [{ whatsapp: tel }, { telefone: tel }],
      },
      select: { id: true, whatsapp: true, telefone: true },
    });
    if (!cliente) throw new NotFoundError('Cliente não encontrado para este telefone');

    if (!env.JWT_PORTAL_SECRET) throw new BusinessRuleError('JWT_PORTAL_SECRET não configurado');

    const token = signJwt({ tenantSchema, clienteId: cliente.id, telefone: tel }, env.JWT_PORTAL_SECRET, 60 * 60 * 24);
    return { data: { token } };
  }

  async listarOs(clienteId: string) {
    const os = await this.prisma.ordemServico.findMany({
      where: { clienteId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        numero: true,
        status: true,
        createdAt: true,
        veiculo: { select: { placa: true, marca: true, modelo: true } },
      },
    });
    return { data: os };
  }

  async buscarOs(osId: string, clienteId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, clienteId, deletedAt: null },
      select: {
        id: true,
        numero: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        // W3-B: o cliente vê o tanque e o tipo; controle interno e prioridade são dados internos e NUNCA saem aqui.
        nivelTanque: true,
        tipoOs: { select: { nome: true } },
        veiculo: { select: { placa: true, marca: true, modelo: true } },
        desconto: true,
        total: true,
        // Valores do orçamento do próprio cliente (para o total ao vivo); custo e preço unitário não saem.
        itens: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, descricao: true, tipo: true, fornecidoPeloCliente: true, aprovado: true, total: true },
        },
      },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    return { data: os };
  }

  async aprovarOrcamento(
    osId: string,
    clienteId: string,
    itensAprovados?: string[],
    itensExibidos?: string[],
    versaoExibida?: string,
  ) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, clienteId, deletedAt: null },
      include: { cliente: { select: { nome: true } } },
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    const osService = new OsService(this.prisma);
    const { recusados } = await osService.aprovarPeloCliente(
      osId,
      clienteId,
      itensAprovados,
      itensExibidos,
      versaoExibida,
    );
    const aviso = recusados ? ` (${recusados} ${recusados === 1 ? 'item recusado' : 'itens recusados'})` : '';

    const destinatarios = await buscarUsuariosPorRoles(this.prisma, ['OWNER', 'MANAGER', 'RECEPTIONIST']);
    const notif = new NotificacaoService(this.prisma);
    await Promise.all(
      destinatarios.map((usuarioId) =>
        notif.criar({
          usuarioId,
          tipo: 'ORCAMENTO_APROVADO',
          titulo: 'Orçamento aprovado pelo cliente',
          mensagem: `OS #${os.numero} — ${os.cliente.nome}${aviso}`,
          link: `/os/${os.id}`,
        }),
      ),
    );

    return { data: { ok: true }, message: 'Orçamento aprovado' };
  }
}
