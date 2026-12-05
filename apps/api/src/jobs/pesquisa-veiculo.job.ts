import { Queue, Worker } from 'bullmq';
import type { Prisma } from '@prisma/client';

import { redis, CACHE_KEYS, cacheGet, cacheSet } from '../lib/redis.js';
import { comClienteTenant } from '../lib/prisma-tenant.js';
import { consultarPlaca, type DadosBrutosPlaca } from '../lib/placa-api.js';
import { tentarEnriquecerComFipe } from '../lib/fipe.js';

export type PesquisaVeiculoJobData = {
  tenantSchema: string;
  placa: string;
  veiculoId?: string | null;
  userId?: string | null;
};

export type DadosTecnicos = {
  chassi?: string;
  motor?: string;
  cilindradas?: number;
  potencia?: string;
  torqueMotor?: string;
  combustivel?: string;
  cambio?: string;

  comprimento?: number;
  largura?: number;
  altura?: number;
  pesoKg?: number;

  oleoMotor?: string;
  capacidadeOleoL?: number;
  oleoGasolina?: string;
  fluido_freio?: string;
  fluido_cambio?: string;

  fipe?: {
    codigo: string;
    valor: string;
    referencia: string;
  };

  planoRevisao?: { km: number; descricao: string; itens: string[] }[];
  torqueApertos?: { componente: string; torque: string }[];

  fonte?: string;
  consultadoEm?: string;
};

export const pesquisaVeiculoQueue = new Queue<PesquisaVeiculoJobData>('pesquisa-veiculo', {
  connection: redis,
});

function normalizeDados(dados: DadosBrutosPlaca, fipe: { codigo: string; valor: string; referencia: string } | null): DadosTecnicos {
  const nowIso = new Date().toISOString();
  const out: DadosTecnicos = {
    chassi: dados.chassi ?? undefined,
    motor: dados.motor ?? undefined,
    combustivel: dados.combustivel ?? undefined,
    fonte: dados.fonte ?? undefined,
    consultadoEm: nowIso,
  };
  if (fipe) out.fipe = fipe;
  return out;
}

export async function registerPesquisaVeiculoJob() {
  new Worker<PesquisaVeiculoJobData>(
    'pesquisa-veiculo',
    async (job) => {
      const { placa, tenantSchema, veiculoId, userId } = job.data;

      await job.updateProgress(10);

      const cached = await cacheGet<DadosTecnicos>(CACHE_KEYS.veiculoByPlaca(placa));
      if (cached) {
        // Mantém consistência: se veio com veiculoId, persistimos o cache no veículo.
        if (veiculoId) {
          await comClienteTenant(tenantSchema, (prisma) =>
            prisma.veiculo.update({
              where: { id: veiculoId },
              data: { dadosTecnicos: cached as unknown as Prisma.InputJsonValue, updatedBy: userId ?? undefined },
            }),
          );
        }
        await job.updateProgress(100);
        return cached;
      }

      const dadosBrutos = await consultarPlaca(placa);
      await job.updateProgress(40);

      const fipeValor = await tentarEnriquecerComFipe({ marca: dadosBrutos.marca, modelo: dadosBrutos.modelo, ano: dadosBrutos.ano });
      await job.updateProgress(70);

      const fipe = fipeValor
        ? { codigo: fipeValor.CodigoFipe, valor: fipeValor.Valor, referencia: fipeValor.MesReferencia }
        : null;

      const dadosTecnicos = normalizeDados(dadosBrutos, fipe);

      if (veiculoId) {
        await comClienteTenant(tenantSchema, (prisma) =>
          prisma.veiculo.update({
            where: { id: veiculoId },
            data: { dadosTecnicos: dadosTecnicos as unknown as Prisma.InputJsonValue, updatedBy: userId ?? undefined },
          }),
        );
      }

      await cacheSet(CACHE_KEYS.veiculoByPlaca(placa), dadosTecnicos, 60 * 60 * 24);
      await job.updateProgress(100);
      return dadosTecnicos;
    },
    { connection: redis },
  );
}

