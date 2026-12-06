import { z } from 'zod';

export const VagaSchema = z.object({
  codigo: z.string().min(1).max(10),
  nome: z.string().min(2).max(100),
  tipo: z.enum([
    'ELEVADOR',
    'BAIA_INTERNA',
    'BAIA_EXTERNA',
    'AREA_LAVAGEM',
    'AREA_FUNILARIA',
    'ESTACIONAMENTO',
  ]),
  capacidade: z.number().int().min(1).default(1),
  observacoes: z.string().optional(),
});

export type VagaInput = z.input<typeof VagaSchema>;
export type Vaga = z.infer<typeof VagaSchema>;

export const AlocacaoSchema = z.object({
  vagaId: z.string().uuid(),
  ordemServicoId: z.string().uuid(),
  funcionarioId: z.string().uuid().optional(),
});

export type AlocacaoInput = z.input<typeof AlocacaoSchema>;
export type Alocacao = z.infer<typeof AlocacaoSchema>;

export const VagaStatusSchema = z.object({
  id: z.string(),
  codigo: z.string(),
  nome: z.string(),
  tipo: z.string(),
  status: z.enum(['LIVRE', 'OCUPADA', 'RESERVADA', 'MANUTENCAO']),
  alocacaoAtiva: z
    .object({
      id: z.string(),
      ordemServicoId: z.string(),
      numeroOs: z.string(),
      /** W3-B: OS prioritária ganha destaque no card. */
      prioridade: z.boolean().optional(),
      veiculo: z.object({ placa: z.string(), modelo: z.string(), marca: z.string() }),
      cliente: z.object({ nome: z.string() }),
      funcionario: z.object({ nome: z.string() }).nullable(),
      inicio: z.string(),
      tempoMinutos: z.number(),
    })
    .nullable(),
});

export type VagaStatus = z.infer<typeof VagaStatusSchema>;

