import axios, { AxiosHeaders } from 'axios';
import { env } from './env.js';

export const api = axios.create({
  baseURL: env.API_URL,
});

type ClerkLike = {
  session?: { getToken: () => Promise<string | null> };
};

declare global {
  interface Window {
    Clerk?: ClerkLike;
  }
}

api.interceptors.request.use(async (config) => {
  const headers = AxiosHeaders.from(config.headers);
  config.headers = headers;

  const existingAuth = headers.get('Authorization');

  if (existingAuth) return config;

  if (env.API_TOKEN) {
    headers.set('Authorization', `Bearer ${env.API_TOKEN}`);
    return config;
  }

  const clerkToken = await window.Clerk?.session?.getToken?.();
  if (clerkToken) {
    headers.set('Authorization', `Bearer ${clerkToken}`);
    return config;
  }

  const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(env.API_URL);

  // Fallback para desenvolvimento local (inclui `vite preview`, onde `import.meta.env.DEV` pode ser false).
  if (import.meta.env.DEV || isLocalApi) {
    headers.set('Authorization', 'Bearer dev-token');
  }

  return config;
});
