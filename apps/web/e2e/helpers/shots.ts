// Capturas de tela dos specs vão para um diretório ignorado pelo git (test-results/), para que rodar a
// suíte não reescreva os PNGs versionados em e2e/screenshots.
export const SHOTS = process.env.E2E_SHOTS_DIR ?? 'test-results/shots';
