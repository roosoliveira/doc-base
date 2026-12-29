import { test, expect, request as pwRequest } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { asUser } from './helpers';

const API = process.env.API_URL ?? 'http://localhost:3000';
const MCP = process.env.MCP_URL ?? 'http://localhost:3100';
const PUBLIC = process.env.PUBLIC_SITE_URL ?? 'http://localhost:3300';

test('multi-tenant: Ana escolhe entre Acme e Beta; Rita só vê a Acme', async ({ browser }) => {
  const ana = await asUser(browser, 'ana@acme.test');
  await ana.page.goto('/');
  await expect(ana.page.getByText('Acme Atendimento')).toBeVisible();
  await expect(ana.page.getByText('Beta Varejo')).toBeVisible();
  const rita = await asUser(browser, 'rita@acme.test');
  await rita.page.goto('/');
  await expect(rita.page).toHaveURL(/\/t\/acme/); // única Empresa → entra direto
  await rita.page.goto('/t/beta');
  await expect(rita.page.getByText('Loja')).toHaveCount(0);
});

test('leitora lê o publicado, não edita e não enxerga o Jurídico', async ({ browser }) => {
  const { page } = await asUser(browser, 'rita@acme.test');
  await page.goto('/t/acme/d/procedimento-de-reembolso');
  await expect(page.getByRole('heading', { name: 'Procedimento de reembolso' }).first()).toBeVisible();
  await expect(page.getByText('7 dias úteis').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
  await expect(page.getByText('Jurídico')).toHaveCount(0);
  await page.goto('/t/acme/d/acordo-de-confidencialidade-com-fornecedores');
  await expect(page.getByText('Cláusulas confidenciais')).toHaveCount(0);
  await page.goto('/t/acme/busca?q=confidencialidade');
  await expect(page.getByText('Acordo de confidencialidade')).toHaveCount(0);
});

test('aprovação: Alice aprova a revisão do FAQ e a leitora vê a v2', async ({ browser }) => {
  const rita = await asUser(browser, 'rita@acme.test');
  await rita.page.goto('/t/acme/d/faq-de-entregas');
  await expect(rita.page.getByText('até 3 dias úteis').first()).toBeVisible();
  await expect(rita.page.getByText('aos sábados')).toHaveCount(0); // rascunho em revisão não aparece

  const edu = await asUser(browser, 'edu@acme.test');
  await edu.page.goto('/t/acme/d/faq-de-entregas/revisao');
  await expect(edu.page.getByRole('button', { name: 'Aprovar' }).first()).toBeDisabled(); // sem autoaprovação

  const alice = await asUser(browser, 'alice@acme.test');
  await alice.page.goto('/t/acme');
  await expect(alice.page.getByText('FAQ de entregas').first()).toBeVisible(); // Pendências
  await alice.page.goto('/t/acme/d/faq-de-entregas/revisao');
  await alice.page.getByRole('button', { name: 'Aprovar' }).first().click();
  await alice.page.getByRole('dialog').getByRole('button', { name: 'Aprovar' }).click();
  await expect(alice.page.getByRole('dialog')).toHaveCount(0);

  await rita.page.reload();
  await expect(rita.page.getByText('aos sábados').first()).toBeVisible();
  await expect(rita.page.getByText('v2').first()).toBeVisible();
});

test('MCP com Chave de API: busca e lê só o publicado', async () => {
  const key = readFileSync(new URL('../.mcp-key', import.meta.url), 'utf8').trim();
  const r = await pwRequest.newContext();
  const call = (method: string, params: any = {}) => r.post(`${MCP}/mcp`, { headers: { authorization: `Bearer ${key}`, accept: 'application/json, text/event-stream' }, data: { jsonrpc: '2.0', id: 1, method, params } });
  const s = await (await call('tools/call', { name: 'search', arguments: { query: 'tom de voz emojis no chat' } })).json();
  expect(s.result.structuredContent.hits[0].title).toBe('Tom de voz da Acme');
  const all = await (await call('tools/call', { name: 'search', arguments: { query: 'cláusulas confidenciais multa vazamento' } })).json();
  expect(JSON.stringify(all)).not.toContain('Acordo de confidencialidade');
  expect((await r.post(`${MCP}/mcp`, { data: {} })).status()).toBe(401);
  const meta = await (await r.get(`${API}/.well-known/oauth-authorization-server`)).json();
  expect(meta.code_challenge_methods_supported).toContain('S256');
});

test('site público mostra só o Espaço Institucional publicado', async ({ page }) => {
  await page.goto(`${PUBLIC}/s/acme`);
  await expect(page.getByText('Código de ética e conduta').first()).toBeVisible();
  await expect(page.getByText('Procedimento de reembolso')).toHaveCount(0);
  await page.getByText('Código de ética e conduta').first().click();
  await expect(page.getByText('Integridade').first()).toBeVisible();
  expect((await page.goto(`${PUBLIC}/s/nao-existe`))!.status()).toBe(404);
});
