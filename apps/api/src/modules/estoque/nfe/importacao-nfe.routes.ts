import multipart, { type MultipartFile } from '@fastify/multipart';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ConfirmarImportacaoNfeSchema, ListarImportacoesNfeQuerySchema, TAMANHO_MAXIMO_XML_NFE } from '@oficina/shared';

import { ValidationError } from '../../../lib/errors.js';
import { authMiddleware, requirePermission, tenantMiddleware } from '../../../middleware/tenant.middleware.js';
import { ImportacaoNfeService } from './importacao-nfe.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

// Mexe em estoque, custo e financeiro: dono e gerente (e só quem vê custo).
const pre = [
  async (req: FastifyRequest) => {
    (req as { multipartLido?: boolean }).multipartLido = true;
  },
  authMiddleware,
  tenantMiddleware,
  requirePermission('estoque:importar-nfe'),
  requirePermission('custo:ver'),
];

export async function importacaoNfeRoutes(app: FastifyInstance) {
  // Registrado SÓ neste plugin (encapsulado): o limite é o da rota, 2 MB, e um arquivo por requisição.
  // `attachFieldsToBody` faz o parse do multipart no preValidation (antes dos preHandlers assíncronos): ler o stream
  // com `req.file()` depois de um preHandler deixava um 'error' sem ouvinte ("Part terminated early") derrubar o processo.
  await app.register(multipart, {
    attachFieldsToBody: true,
    limits: { fileSize: TAMANHO_MAXIMO_XML_NFE, files: 1, fields: 8, parts: 12 },
  });

  // Erros do multipart (corpo truncado, 2 arquivos, > 2 MB) viram 400 claro; o resto segue o tratador global.
  // O que falha ANTES dos preHandlers (parse do multipart no preValidation) é erro de envio, não do servidor.
  const tratadorGlobal = app.errorHandler;
  app.setErrorHandler(function (err, req, reply) {
    const lido = (req as { multipartLido?: boolean }).multipartLido === true;
    const codigo = (err as { code?: string }).code ?? '';
    if (!lido && req.isMultipart()) {
      const msg =
        codigo === 'FST_REQ_FILE_TOO_LARGE'
          ? 'O arquivo passa de 2 MB'
          : 'Envio inválido: mande um único arquivo .xml, completo e de até 2 MB';
      return tratadorGlobal.call(this, new ValidationError(msg), req, reply);
    }
    return tratadorGlobal.call(this, err, req, reply);
  });

  // 1º passo: multipart com UM arquivo .xml (limite de 2 MB da rota, não o global). Não grava nada.
  app.post('/estoque/importacao-nfe/previa', { preHandler: pre }, async (req) => {
    if (!req.isMultipart()) throw new ValidationError('Envie o XML da nota como multipart/form-data (campo "arquivo")');
    const campo = (req.body as { arquivo?: unknown } | undefined)?.arquivo;
    if (Array.isArray(campo)) throw new ValidationError('Envio inválido: mande um único arquivo .xml');
    const arquivo = campo as MultipartFile | undefined;
    if (!arquivo || typeof arquivo.toBuffer !== 'function') throw new ValidationError('Nenhum arquivo enviado (campo "arquivo")');
    if (!/\.xml$/i.test(arquivo.filename ?? '')) throw new ValidationError('Envie um arquivo .xml');
    const bytes = await arquivo.toBuffer();
    if (arquivo.file.truncated) throw new ValidationError('O arquivo passa de 2 MB');
    // Os parâmetros (considerarDesconto, atualizacao, lancarFinanceiro, casamentoPadrao) vêm na query string.
    return new ImportacaoNfeService(req.prisma!).previa(bytes, req.query);
  });

  // 2º passo: tudo numa transação só; o servidor relê o XML e refaz as contas.
  app.post(
    '/estoque/importacao-nfe/confirmar',
    { preHandler: pre, bodyLimit: Math.ceil((TAMANHO_MAXIMO_XML_NFE * 4) / 3) + 512 * 1024 },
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
