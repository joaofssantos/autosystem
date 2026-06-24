export const ROLES = {
  OWNER: 'owner',
  MANAGER: 'manager',
  RECEPTIONIST: 'receptionist',
  MECHANIC: 'mechanic',
  CUSTOMER: 'customer',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export type TipoCliente = 'PF' | 'PJ';
export type TipoComissao = 'PERCENTUAL' | 'VALOR_FIXO';

export type StatusVaga = 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
export type StatusPedido = 'RASCUNHO' | 'ENVIADO' | 'RECEBIDO' | 'CANCELADO';
export type StatusOs =
  | 'ABERTA'
  | 'AGUARDANDO_APROVACAO'
  | 'APROVADA'
  | 'EM_EXECUCAO'
  | 'AGUARDANDO_PECA'
  | 'PRONTA'
  | 'ENTREGUE'
  | 'CANCELADA';

export type TipoChecklist = 'ENTRADA' | 'SAIDA' | 'DVI' | 'INSPECAO';
export type StatusSemaforo = 'OK' | 'ATENCAO' | 'CRITICO';
export type StatusDiagnostico = 'EM_ANDAMENTO' | 'CONCLUIDO';

export type ApiMeta = {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type ApiErrorResponse = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type ApiListResponse<T> = { data: T[]; meta: ApiMeta };
export type ApiItemResponse<T> = { data: T };
export type ApiMutationResponse<T> = { data: T; message: string };
export type ApiResponse<T> = ApiListResponse<T> | ApiItemResponse<T> | ApiMutationResponse<T> | ApiErrorResponse;
