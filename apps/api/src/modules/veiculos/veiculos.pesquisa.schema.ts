import { z } from 'zod';

export const PesquisarVeiculoParamsSchema = z.object({
  id: z.string().uuid(),
});

