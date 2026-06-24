import { z } from 'zod';

export const PaginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
});

export type PaginationInput = z.input<typeof PaginationSchema>;
export type Pagination = z.output<typeof PaginationSchema>;

export function buildMeta(total: number, page: number, pageSize: number) {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  const totalPages = pageSize > 0 ? Math.ceil(safeTotal / pageSize) : 0;

  return {
    total: safeTotal,
    page,
    pageSize,
    totalPages,
  };
}

export function paginate<T>(items: readonly T[], pagination: Pagination) {
  const startIndex = (pagination.page - 1) * pagination.pageSize;
  const endIndex = startIndex + pagination.pageSize;

  const data = items.slice(startIndex, endIndex);
  const meta = buildMeta(items.length, pagination.page, pagination.pageSize);

  return { data, meta };
}

