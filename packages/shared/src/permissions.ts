import type { Role } from './types/roles.js';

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

  // Pátio
  'patio:read': ['owner', 'manager', 'receptionist', 'mechanic'],
  'patio:write': ['owner', 'manager', 'receptionist'],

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

  // Configurações
  'config:read': ['owner', 'manager'],
  'config:write': ['owner'],
  'config:billing': ['owner'],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

