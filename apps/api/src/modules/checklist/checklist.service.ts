import crypto from 'node:crypto';
import { Prisma, type PrismaClient, type TipoChecklist } from '@prisma/client';
import { buildMeta } from '@oficina/shared';

import { BusinessRuleError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { gerarPresignedUrl, uploadObject } from '../../lib/r2.js';
import type {
  AprovarDviBody,
  AssinarBody,
  AtualizarTemplateBody,
  AtualizarTemplateItemBody,
  CriarTemplateBody,
  CriarTemplateItemBody,
  IniciarChecklistBody,
  ListarTemplatesQuery,
  SalvarRespostasBody,
  UploadUrlBody,
} from './checklist.schema.js';

function randomKey(prefix: string, ext: string) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  return `${prefix}/${ts}-${crypto.randomUUID()}.${ext}`;
}

function parseBase64Png(dataUrlOrBase64: string): Uint8Array {
  const match = dataUrlOrBase64.match(/^data:(?<mime>image\/png);base64,(?<data>.+)$/);
  const raw = match?.groups?.data ?? dataUrlOrBase64;
  const buf = Buffer.from(raw, 'base64');
  return new Uint8Array(buf);
}

export class ChecklistService {
  constructor(private prisma: PrismaClient) {}

  async listarTemplates(params: ListarTemplatesQuery) {
    const where = {
      deletedAt: null,
      ...(typeof params.ativo === 'boolean' ? { ativo: params.ativo } : { ativo: true }),
      ...(params.tipo ? { tipo: params.tipo } : {}),
    } satisfies Prisma.ChecklistTemplateWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.checklistTemplate.count({ where }),
      this.prisma.checklistTemplate.findMany({
        where,
        orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { _count: { select: { itens: true } } },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarTemplate(id: string) {
    const tpl = await this.prisma.checklistTemplate.findFirst({
      where: { id, deletedAt: null },
      include: { itens: { orderBy: { ordem: 'asc' } } },
    });
    if (!tpl) throw new NotFoundError('Template não encontrado');
    return { data: tpl };
  }

  async criarTemplate(data: CriarTemplateBody, userId: string) {
    const existing = await this.prisma.checklistTemplate.findFirst({ where: { nome: data.nome, deletedAt: null } });
    if (existing) throw new ConflictError('Já existe um template com este nome');

    const created = await this.prisma.checklistTemplate.create({
      data: {
        nome: data.nome,
        tipo: data.tipo,
        ativo: true,
        itens: data.itens
          ? {
              create: data.itens.map((i) => ({
                categoria: i.categoria,
                descricao: i.descricao,
                tipo: i.tipo,
                obrigatorio: i.obrigatorio ?? false,
                ordem: i.ordem ?? 0,
              })),
            }
          : undefined,
      },
      include: { itens: true },
    });

    return { data: created, message: 'Template criado com sucesso' };
  }

  async atualizarTemplate(id: string, data: AtualizarTemplateBody, userId: string) {
    const tpl = await this.prisma.checklistTemplate.findFirst({ where: { id, deletedAt: null } });
    if (!tpl) throw new NotFoundError('Template não encontrado');

    if (data.nome && data.nome !== tpl.nome) {
      const existing = await this.prisma.checklistTemplate.findFirst({ where: { nome: data.nome, deletedAt: null } });
      if (existing) throw new ConflictError('Já existe um template com este nome');
    }

    const updated = await this.prisma.checklistTemplate.update({
      where: { id },
      data: {
        ...(data.nome ? { nome: data.nome } : {}),
        ...(data.tipo ? { tipo: data.tipo } : {}),
        ...(typeof data === 'object' ? {} : {}),
      },
    });

    return { data: updated, message: 'Template atualizado' };
  }

  async inativarTemplate(id: string) {
    const tpl = await this.prisma.checklistTemplate.findFirst({ where: { id, deletedAt: null } });
    if (!tpl) throw new NotFoundError('Template não encontrado');

    const instances = await this.prisma.checklist.count({ where: { templateId: id } });
    if (instances > 0) {
      await this.prisma.checklistTemplate.update({ where: { id }, data: { ativo: false } });
      return { data: { id }, message: 'Template inativado (instâncias existentes)' };
    }

    await this.prisma.checklistTemplate.update({ where: { id }, data: { ativo: false, deletedAt: new Date() } });
    return { data: { id }, message: 'Template inativado' };
  }

  async adicionarItem(templateId: string, data: CriarTemplateItemBody) {
    const tpl = await this.prisma.checklistTemplate.findFirst({ where: { id: templateId, deletedAt: null } });
    if (!tpl) throw new NotFoundError('Template não encontrado');

    const item = await this.prisma.checklistTemplateItem.create({
      data: {
        templateId,
        categoria: data.categoria,
        descricao: data.descricao,
        tipo: data.tipo,
        obrigatorio: data.obrigatorio ?? false,
        ordem: data.ordem ?? 0,
      },
    });

    return { data: item, message: 'Item adicionado' };
  }

  async atualizarItem(templateId: string, itemId: string, data: AtualizarTemplateItemBody) {
    const item = await this.prisma.checklistTemplateItem.findFirst({ where: { id: itemId, templateId } });
    if (!item) throw new NotFoundError('Item não encontrado');

    const updated = await this.prisma.checklistTemplateItem.update({
      where: { id: itemId },
      data: {
        ...(data.categoria ? { categoria: data.categoria } : {}),
        ...(data.descricao ? { descricao: data.descricao } : {}),
        ...(data.tipo ? { tipo: data.tipo } : {}),
        ...(data.obrigatorio !== undefined ? { obrigatorio: data.obrigatorio } : {}),
        ...(data.ordem !== undefined ? { ordem: data.ordem } : {}),
      },
    });
    return { data: updated, message: 'Item atualizado' };
  }

  async removerItem(templateId: string, itemId: string) {
    const item = await this.prisma.checklistTemplateItem.findFirst({ where: { id: itemId, templateId } });
    if (!item) throw new NotFoundError('Item não encontrado');
    await this.prisma.checklistTemplateItem.delete({ where: { id: itemId } });
    return { data: { id: itemId }, message: 'Item removido' };
  }

  async buscarChecklist(osId: string) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { ordemServicoId: osId },
      include: {
        template: { include: { itens: { orderBy: { ordem: 'asc' } } } },
        respostas: { orderBy: { updatedAt: 'desc' } },
      },
    });
    return { data: checklist };
  }

  async iniciarChecklist(osId: string, data: IniciarChecklistBody, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.status === 'ENTREGUE' || os.status === 'CANCELADA') {
      throw new BusinessRuleError('Não é possível iniciar checklist em OS finalizada');
    }

    const existing = await this.prisma.checklist.findFirst({ where: { ordemServicoId: osId } });
    if (existing) throw new ConflictError('Checklist já iniciado para esta OS');

    const template = await this.prisma.checklistTemplate.findFirst({ where: { id: data.templateId, deletedAt: null, ativo: true } });
    if (!template) throw new NotFoundError('Template não encontrado');

    const created = await this.prisma.checklist.create({
      data: {
        ordemServicoId: osId,
        templateId: data.templateId,
        tipo: data.tipo as TipoChecklist,
        createdBy: userId,
      },
      include: { template: { include: { itens: { orderBy: { ordem: 'asc' } } } }, respostas: true },
    });

    return { data: created, message: 'Checklist iniciado' };
  }

  async salvarRespostas(checklistId: string, data: SalvarRespostasBody) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId },
      include: { ordemServico: true },
    });
    if (!checklist) throw new NotFoundError('Checklist não encontrado');
    if (checklist.ordemServico.status === 'ENTREGUE' || checklist.ordemServico.status === 'CANCELADA') {
      throw new BusinessRuleError('Checklist não pode ser editado: OS finalizada');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const r of data.respostas) {
        if (r.checklistRespostaId) {
          await tx.checklistResposta.update({
            where: { id: r.checklistRespostaId },
            data: {
              itemDescricao: r.itemDescricao,
              categoria: r.categoria,
              status: (r.status as any) ?? null,
              valor: r.valor ?? null,
              observacao: r.observacao ?? null,
              fotos: r.fotos ?? [],
            },
          });
        } else {
          await tx.checklistResposta.create({
            data: {
              checklistId,
              itemDescricao: r.itemDescricao,
              categoria: r.categoria,
              status: (r.status as any) ?? null,
              valor: r.valor ?? null,
              observacao: r.observacao ?? null,
              fotos: r.fotos ?? [],
            },
          });
        }
      }

      return tx.checklist.findFirst({
        where: { id: checklistId },
        include: { template: { include: { itens: true } }, respostas: true },
      });
    });

    return { data: updated, message: 'Respostas salvas' };
  }

  async concluirChecklist(checklistId: string, userId: string) {
    const checklist = await this.prisma.checklist.findFirst({ where: { id: checklistId }, include: { ordemServico: true, template: { include: { itens: true } }, respostas: true } });
    if (!checklist) throw new NotFoundError('Checklist não encontrado');
    if (checklist.ordemServico.status === 'ENTREGUE' || checklist.ordemServico.status === 'CANCELADA') {
      throw new BusinessRuleError('Checklist não pode ser concluído: OS finalizada');
    }

    const obrigatorios = checklist.template.itens.filter((i) => i.obrigatorio);
    const preenchidos = new Set(checklist.respostas.map((r) => `${r.categoria}::${r.itemDescricao}`));
    const pendentes = obrigatorios.filter((i) => !preenchidos.has(`${i.categoria}::${i.descricao}`));
    if (pendentes.length > 0) {
      throw new BusinessRuleError('Existem itens obrigatórios pendentes');
    }

    const updated = await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { concluidoEm: new Date(), updatedBy: userId },
    });
    return { data: updated, message: 'Checklist concluído' };
  }

  async salvarAssinatura(checklistId: string, base64: string, tenantSchema: string) {
    const checklist = await this.prisma.checklist.findFirst({ where: { id: checklistId } });
    if (!checklist) throw new NotFoundError('Checklist não encontrado');

    const key = randomKey(`checklists/${tenantSchema}/${checklistId}/assinaturas`, 'png');
    const body = parseBase64Png(base64);
    const { fileUrl } = await uploadObject({ key, contentType: 'image/png', body });

    const updated = await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { assinaturaUrl: fileUrl },
    });

    return { data: updated, message: 'Assinatura salva' };
  }

  async gerarUploadUrl(data: UploadUrlBody, tenantSchema: string) {
    const safeFilename = data.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = safeFilename.split('.').pop()?.toLowerCase() ?? 'jpg';
    const key = randomKey(`checklists/${tenantSchema}/uploads`, ext);
    return { data: await gerarPresignedUrl(key, data.contentType) };
  }

  async gerarDviToken(checklistId: string) {
    const checklist = await this.prisma.checklist.findFirst({ where: { id: checklistId }, include: { ordemServico: true } });
    if (!checklist) throw new NotFoundError('Checklist não encontrado');

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const token = crypto.randomUUID();

    const created = await this.prisma.dviToken.upsert({
      where: { ordemServicoId: checklist.ordemServicoId },
      create: { ordemServicoId: checklist.ordemServicoId, token, expiresAt },
      update: { token, expiresAt, usedAt: null },
    });

    return { data: created, message: 'Token gerado' };
  }

  async buscarDviPublico(token: string) {
    const t = await this.prisma.dviToken.findFirst({
      where: { token },
      include: {
        ordemServico: {
          include: {
            cliente: true,
            veiculo: true,
            checklist: {
              include: {
                template: { include: { itens: { orderBy: { ordem: 'asc' } } } },
                respostas: true,
              },
            },
          },
        },
      },
    });
    if (!t) throw new NotFoundError('Token não encontrado');
    if (t.expiresAt.getTime() <= Date.now()) throw new NotFoundError('Token não encontrado');

    return { data: { token: t.token, expiresAt: t.expiresAt.toISOString(), ordemServico: t.ordemServico } };
  }

  async aprovarDvi(token: string, data: AprovarDviBody) {
    const t = await this.prisma.dviToken.findFirst({ where: { token } });
    if (!t) throw new NotFoundError('Token não encontrado');
    if (t.expiresAt.getTime() <= Date.now()) throw new NotFoundError('Token não encontrado');

    await this.prisma.$transaction(async (tx) => {
      if (data.itensAprovados.length) {
        await tx.checklistResposta.updateMany({
          where: { id: { in: data.itensAprovados } },
          data: { observacao: 'APROVADO_PELO_CLIENTE' },
        });
      }
      await tx.dviToken.update({ where: { id: t.id }, data: { usedAt: new Date() } });
    });

    return { data: { token }, message: 'DVI aprovado' };
  }
}
