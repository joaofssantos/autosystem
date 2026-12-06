import type { Role } from './types/index.js';

export const PERMISSIONS = {
  // Clientes
  'cliente:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'cliente:write': ['owner', 'manager', 'receptionist'],
  'cliente:delete': ['owner', 'manager'],

  // Veículos
  'veiculo:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'veiculo:write': ['owner', 'manager', 'receptionist'],

  // OS
  'os:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'os:write': ['owner', 'manager', 'receptionist', 'mechanic'],
  'os:delete': ['owner', 'manager'],
  'os:fechar': ['owner', 'manager', 'receptionist'],
  'os:cancelar': ['owner', 'manager'],

  // Estoque
  'estoque:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'estoque:write': ['owner', 'manager'],
  'estoque:delete': ['owner'],
  // W2-4: importar a NF-e de compra mexe em custo, estoque e financeiro (a rota exige também 'custo:ver').
  'estoque:importar-nfe': ['owner', 'manager'],

  // Balcão (venda direta de peças — W1-11)
  'balcao:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'balcao:write': ['owner', 'manager', 'receptionist'],
  'balcao:cancelar': ['owner', 'manager'],

  // Agenda
  'agenda:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'agenda:write': ['owner', 'manager', 'receptionist'],

  // Preventiva por validade (W1-10): ler → todos menos customer; agir → recepção em diante
  'preventiva:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'preventiva:write': ['owner', 'manager', 'receptionist'],

  // Pátio
  'patio:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'patio:write': ['owner', 'manager', 'receptionist'],

  // Serviços
  'servicos:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'servicos:write': ['owner', 'manager'],
  'servicos:delete': ['owner'],

  // Checklist / DVI
  'checklist:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'checklist:write': ['owner', 'manager', 'receptionist', 'mechanic'],

  // Funcionários
  'funcionario:read': ['owner', 'manager'],
  'funcionario:write': ['owner', 'manager'],
  'funcionario:delete': ['owner'],

  // Relatórios
  'relatorio:operacional': ['owner', 'manager', 'receptionist'],
  'relatorio:financeiro': ['owner', 'manager'],

  // Dashboard
  'dashboard:operacional': ['owner', 'manager', 'receptionist', 'mechanic'],
  'dashboard:gerencial': ['owner', 'manager'],

  // Diagnóstico IA
  'diagnostico:use': ['owner', 'manager', 'mechanic'],

  // Pesquisa de Veículo
  'pesquisa:read': ['owner', 'manager', 'receptionist', 'mechanic'],

  // CRM
  'crm:read': ['owner', 'manager', 'receptionist'],
  'crm:write': ['owner', 'manager', 'receptionist'],

  // Financeiro (contas a receber, pagamentos da OS, inadimplência)
  'financeiro:read': ['owner', 'manager', 'receptionist'],
  'financeiro:write': ['owner', 'manager', 'receptionist'],
  'financeiro:estornar': ['owner', 'manager'],
  'financeiro:config': ['owner', 'manager'],

  // Configurações
  'config:read': ['owner', 'manager'],
  'config:write': ['owner'],
  'config:billing': ['owner'],
  // W2-5: só meta de lucro e início da apuração (o resto da configuração segue 'config:write').
  'config:indicadores': ['owner', 'manager'],
  // W2-9: chaves de integração (WhatsApp, placa) só para o dono; os demais recebem o valor mascarado.
  'config:segredos': ['owner'],

  // W2-9: custo de peça, margem/markup/lucro sugerido, CMV e lucro. Quem não tem recebe a resposta SEM esses campos.
  'custo:ver': ['owner', 'manager'],

  // W2-9: passar por cima do limite de desconto (era "dono livre" codificado na W1-8).
  'desconto:acima-limite': ['owner'],

  // W2-9: listar e restaurar cadastros com exclusão lógica.
  'registro:restaurar': ['owner'],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}
