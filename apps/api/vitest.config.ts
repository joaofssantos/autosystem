import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 20000,
    hookTimeout: 20000,
    env: {
      // NODE_ENV=development habilita o bypass de `dev-token` no authMiddleware.
      NODE_ENV: 'development',
      // Evita chamar app.listen() ao importar src/server.ts nos testes de integração.
      NO_LISTEN: '1',
    },
    // Integração usa um único Fastify app real (via app.inject) contra o Postgres local —
    // roda em série para evitar corrida em dados compartilhados (ex: sequência de numeração de OS).
    fileParallelism: false,
  },
});
