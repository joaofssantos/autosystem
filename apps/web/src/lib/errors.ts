import { isAxiosError } from 'axios';

/** Mensagem do servidor (`{ error: { message } }`) ou o texto padrão. Mostra o 422 de regra de negócio como veio. */
export function apiErrorMessage(err: unknown, fallback = 'Não foi possível concluir a operação.'): string {
  if (isAxiosError(err)) {
    const msg = (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message;
    if (msg) return msg;
    if (err.response?.status === 403) return 'Você não tem permissão para esta ação.';
  }
  return fallback;
}

export function isApiStatus(err: unknown, status: number): boolean {
  return isAxiosError(err) && err.response?.status === status;
}
