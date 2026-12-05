import { z } from 'zod';

import { LimiteDescontoPctSchema } from './desconto.schema.js';

export const ClienteSchema = z.object({
  tipo: z.enum(['PF', 'PJ']).default('PF'),
  nome: z.string().min(2, 'Nome é obrigatório').max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  dataNascimento: z.string().datetime().optional(),
  endereco: z
    .object({
      logradouro: z.string().optional(),
      numero: z.string().optional(),
      bairro: z.string().optional(),
      cidade: z.string().optional(),
      // .or(z.literal('')) — formulários (ex: ClienteFormPage) mandam a UF como string vazia por
      // padrão quando o campo não é preenchido; sem isso, z.string().length(2) rejeita "" e o
      // submit falha silenciosamente (o accordion de Endereço fica fechado, sem erro visível).
      uf: z.string().length(2).optional().or(z.literal('')),
      cep: z.string().optional(),
    })
    .optional(),
  observacoes: z.string().optional(),
  ativo: z.boolean().optional(),
  // Financeiro: com o bloqueio ligado, criar OS para o cliente com valor em atraso ACIMA do limite → 422.
  bloqueioInadimplencia: z.boolean().optional(),
  limiteInadimplencia: z
    .number()
    .min(0)
    .max(999_999_999)
    .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
    .optional(),
  limiteDescontoPecas: LimiteDescontoPctSchema,
  limiteDescontoServicos: LimiteDescontoPctSchema,
});

export type ClienteInput = z.input<typeof ClienteSchema>;
export type Cliente = z.infer<typeof ClienteSchema>;

export const VeiculoSchema = z.object({
  clienteId: z.string().uuid(),
  placa: z
    .string()
    .regex(/^[A-Z]{3}[0-9]{1}[A-Z0-9]{1}[0-9]{2}$|^[A-Z]{3}-[0-9]{4}$/, 'Placa inválida'),
  chassi: z.string().optional(),
  renavam: z.string().optional(),
  marca: z.string().min(1),
  modelo: z.string().min(1),
  ano: z.number().int().min(1900).max(new Date().getFullYear() + 1),
  cor: z.string().optional(),
  km: z.number().int().min(0).default(0),
  combustivel: z.string().optional(),
  dadosTecnicos: z.unknown().optional(),
  ativo: z.boolean().optional(),
});

export type VeiculoInput = z.input<typeof VeiculoSchema>;
export type Veiculo = z.infer<typeof VeiculoSchema>;

export const FuncionarioSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  especialidades: z.array(z.string()).default([]),
  tipoComissao: z.enum(['PERCENTUAL', 'VALOR_FIXO']).default('PERCENTUAL'),
  percentualComissao: z.number().min(0).max(1).optional(),
  valorComissao: z.number().positive().optional(),
  valorHora: z.number().positive().optional(),
  ativo: z.boolean().optional(),
});

export type FuncionarioInput = z.input<typeof FuncionarioSchema>;
export type Funcionario = z.infer<typeof FuncionarioSchema>;

export const FornecedorSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  contato: z.string().optional(),
  ativo: z.boolean().optional(),
});

export type FornecedorInput = z.input<typeof FornecedorSchema>;
export type Fornecedor = z.infer<typeof FornecedorSchema>;
