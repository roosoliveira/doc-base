import { defineConfig } from '@playwright/test';
/**
 * E2E contra a stack de dev rodando (api, mcp, collab, worker, web, public).
 * O globalSetup recria os dados demo (pnpm db:seed).
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: { baseURL: process.env.APP_URL ?? 'http://localhost:5173', locale: 'pt-BR', trace: 'retain-on-failure' },
  reporter: [['list']],
});
