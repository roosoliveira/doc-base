import { expect, type Page, type Browser } from '@playwright/test';
export const PASSWORD = 'docbase123';
export async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.locator('input[type=email]').first().fill(email);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL(/entrar/);
}
export async function asUser(browser: Browser, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email);
  return { ctx, page };
}
