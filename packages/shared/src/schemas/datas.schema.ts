import { z } from 'zod';

// Datas de calendário rígidas (anexo H1, j-20261206-de): formato certo E data real (ida e volta igual).
// "2026-02-30", "2026-13-01", "2026-00-10" e "0000-00-00" são rejeitados com 400, nunca chegam ao banco.

const ANO_MIN = 1900;

/** "AAAA-MM-DD" que existe no calendário. */
export const DiaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD')
  .refine((v) => {
    if (Number(v.slice(0, 4)) < ANO_MIN) return false;
    const d = new Date(`${v}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Data inválida');

/** "AAAA-MM" com mês de 01 a 12. */
export const MesSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Use AAAA-MM')
  .refine((v) => Number(v.slice(0, 4)) >= ANO_MIN && Number(v.slice(5, 7)) >= 1 && Number(v.slice(5, 7)) <= 12, 'Mês inválido');
