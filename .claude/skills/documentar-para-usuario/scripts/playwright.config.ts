import { defineConfig } from '@playwright/test';
// Copie para e2e/capturar.tmp.config.ts (precisa do @playwright/test de e2e/node_modules)
export default defineConfig({
  testDir: '.', testMatch: /capturar\.tmp\.spec\.ts/, workers: 1, timeout: 600_000,
  use: { baseURL: 'http://localhost:5173', locale: 'pt-BR', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, actionTimeout: 8000 },
  reporter: [['list']],
});
