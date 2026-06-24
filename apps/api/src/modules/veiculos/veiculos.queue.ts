import { Queue } from 'bullmq';
import { redis } from '../../lib/redis.js';

export const veiculoPesquisaQueue = new Queue('veiculo-pesquisa', {
  connection: redis,
});

