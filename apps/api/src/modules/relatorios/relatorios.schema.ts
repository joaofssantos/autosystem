import { z } from 'zod';

const DateOrDatetimeSchema = z
  .string()
  .trim()
  .transform((value) => {
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (isDateOnly) return `${value}T00:00:00.000Z`;
    return value;
  })
  .pipe(z.string().datetime({ offset: true }));

const DateOrDatetimeEndSchema = z
  .string()
  .trim()
  .transform((value) => {
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (isDateOnly) return `${value}T23:59:59.999Z`;
    return value;
  })
  .pipe(z.string().datetime({ offset: true }));

export const PeriodoQuerySchema = z.object({
  de: DateOrDatetimeSchema,
  ate: DateOrDatetimeEndSchema,
});

export const ProdutividadeQuerySchema = PeriodoQuerySchema.extend({
  funcionarioId: z.string().uuid().optional(),
});
export type ProdutividadeQuery = z.infer<typeof ProdutividadeQuerySchema>;

export const FinanceiroQuerySchema = PeriodoQuerySchema;
export type FinanceiroQuery = z.infer<typeof FinanceiroQuerySchema>;

export const DreQuerySchema = PeriodoQuerySchema;
export type DreQuery = z.infer<typeof DreQuerySchema>;

export const EstoqueQuerySchema = PeriodoQuerySchema.extend({
  categoria: z.enum(['PECA', 'FLUIDO', 'FILTRO', 'FERRAMENTA', 'CONSUMIVEL', 'OUTROS']).optional(),
});
export type EstoqueQuery = z.infer<typeof EstoqueQuerySchema>;

export const ClientesQuerySchema = PeriodoQuerySchema.extend({
  inativosDias: z.coerce.number().int().min(1).default(90),
});
export type ClientesQuery = z.infer<typeof ClientesQuerySchema>;

export const ExportarBodySchema = z.object({
  tipo: z.enum(['produtividade', 'financeiro', 'dre', 'estoque', 'clientes', 'veiculo', 'faturamento-tipo']),
  formato: z.enum(['csv', 'pdf']).default('csv'),
  filtros: z.record(z.unknown()).default({}),
});

export type ExportarBody = z.infer<typeof ExportarBodySchema>;
