import multipart from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ConfirmarImportacaoNfeSchema, ListarImportacoesNfeQuerySchema, TAMANHO_MAXIMO_XML_NFE } from '@oficina/shared';

import { ValidationError } from '../../../lib/errors.js';
import { authMiddleware, requirePermission, tenantMiddleware } from '../../../middleware/tenant.middleware.js';
import { ImportacaoNfeService } from './importacao-nfe.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

// Mexe em estoque, custo e financeiro: dono e gerente (e só quem vê custo).
const pre = [
  authMiddleware,
  tenantMiddleware,
  requirePermission('estoque:importar-nfe'),
  requirePermission('custo:ver'),
];

export async function importacaoNfeRoutes(app: FastifyInstance) {
  // Registrado SÓ neste plugin (encapsulado): o limite é o da rota, 2 MB, e um arquivo por requisição.
  await app.register(multipart, { limits: { fileSize: TAMANHO_MAXIMO_XML_NFE, files: 1, fields: 8, parts: 12 } });

  // 1º passo: multipart com UM arquivo .xml (limite de 2 MB da rota, não o global). Não grava nada.
  app.post('/estoque/importacao-nfe/previa', { preHandler: pre }, async (req) => {
    if (!req.isMultipart()) throw new ValidationError('Envie o XML da nota como multipart/form-data (campo "arquivo")');
    let bytes: Buffer;
    try {
      const arquivo = await req.file();
      if (!arquivo) throw new ValidationError('Nenhum arquivo enviado');
      if (!/\.xml$/i.test(arquivo.filename ?? '')) throw new ValidationError('Envie um arquivo .xml');
      bytes = await arquivo.toBuffer();
      if (arquivo.file.truncated) throw new ValidationError('O arquivo passa de 2 MB');
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      const codigo = (e as { code?: string }).code ?? '';
      if (codigo === 'FST_REQ_FILE_TOO_LARGE') throw new ValidationError('O arquivo passa de 2 MB');
      if (codigo.startsWith('FST_')) throw new ValidationError('Envio inválido: mande um único arquivo .xml');
      throw e;
    }
    // Os parâmetros (considerarDesconto, atualizacao, lancarFinanceiro, casamentoPadrao) vêm na query string.
    return new ImportacaoNfeService(req.prisma!).previa(bytes, req.query);
  });

  // 2º passo: tudo numa transação só; o servidor relê o XML e refaz as contas.
  app.post(
    '/estoque/importacao-nfe/confirmar',
    { preHandler: pre, bodyLimit: TAMANHO_MAXIMO_XML_NFE + 512 * 1024 },
    async (req) => {
      const body = ConfirmarImportacaoNfeSchema.parse(req.body);
      return new ImportacaoNfeService(req.prisma!).confirmar(body, req.user!.id);
    },
  );

  app.get('/estoque/importacao-nfe', { preHandler: pre }, async (req) => {
    const query = ListarImportacoesNfeQuerySchema.parse(req.query);
    return new ImportacaoNfeService(req.prisma!).listar(query);
  });

  app.get('/estoque/importacao-nfe/:id', { preHandler: pre }, async (req) => {
    const params = IdParamsSchema.parse(req.params);
    return new ImportacaoNfeService(req.prisma!).detalhar(params.id);
  });
}
