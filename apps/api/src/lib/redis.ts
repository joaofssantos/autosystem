import { Redis } from 'ioredis';
import { env } from './env.js';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
  family: 4,
});

export const CACHE_KEYS = {
  veiculoPesquisa: (placa: string) => `veiculo_pesquisa:${placa}`,
  // Global (sem prefixo de oficina) de propósito: guarda só o resultado da consulta externa da
  // placa/FIPE (`DadosTecnicos` do job pesquisa-veiculo). Nunca grave aqui dado de uma oficina.
  veiculoByPlaca: (placa: string) => `veiculo:${placa}`,
} as const;

export async function cacheGet<T>(key: string): Promise<T | null> {
  const value = await redis.get(key);
  if (!value) return null;
  return JSON.parse(value) as T;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const payload = JSON.stringify(value);
  await redis.set(key, payload, 'EX', ttlSeconds);
}

export async function cacheDel(key: string): Promise<void> {
  await redis.del(key);
}
