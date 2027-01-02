/**
 * Capturas de tela para o manual do usuário. Copie para e2e/capturar.tmp.spec.ts,
 * edite CAPTURAS e rode `npx playwright test --config capturar.tmp.config.ts` dentro de e2e/.
 * Rode `pnpm db:seed` antes: abrir o editor cria rascunhos.
 */
import { test, type Page, type Locator } from '@playwright/test';
import { asUser } from './tests/helpers';

const SAIDA = process.env.SAIDA ?? `${process.cwd()}/../docs/manual/img/`;
const PUBLICO = 'http://localhost:3300';

type Quem = 'ana@acme.test' | 'edu@acme.test' | 'alice@acme.test' | 'rita@acme.test' | 'anonimo';
type Captura = { nome: string; quem: Quem; url?: string; passos?: (p: Page) => Promise<void> };

// Edite aqui. `url` relativo vai para o app (5173); use PUBLICO + '/s/acme' para o site público.
const CAPTURAS: Captura[] = [
  { nome: 'exemplo-pendencias', quem: 'ana@acme.test', url: '/t/acme' },
  {
    nome: 'exemplo-mover', quem: 'edu@acme.test', url: '/t/acme/d/tom-de-voz-da-acme',
    passos: async (p) => {
      await p.getByRole('button', { name: 'Mais ações' }).click();
      await p.getByRole('menuitem', { name: 'Mover', exact: true }).click();
    },
  },
];

/** Contorno vermelho no elemento principal da tela */
export async function marcar(...ls: Locator[]) {
  for (const l of ls) await l.first().evaluate((el: HTMLElement) => { el.style.outline = '3px solid #ef4444'; el.style.outlineOffset = '3px'; }).catch(() => {});
}

async function ir(p: Page, url: string) {
  await p.goto(url);
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(800);
}

test('capturas do manual', async ({ browser }) => {
  const paginas = new Map<Quem, Page>();
  const pagina = async (q: Quem) => {
    if (!paginas.has(q)) paginas.set(q, q === 'anonimo' ? await (await browser.newContext()).newPage() : (await asUser(browser, q)).page);
    return paginas.get(q)!;
  };
  const falhas: string[] = [];
  for (const c of CAPTURAS) {
    const p = await pagina(c.quem);
    try {
      if (c.url) await ir(p, c.url);
      await c.passos?.(p);
      await p.waitForTimeout(700);
      await p.screenshot({ path: `${SAIDA}${c.nome}.png` });
    } catch (e) {
      falhas.push(`${c.nome}: ${(e as Error).message.split('\n')[0]}`);
    }
    await p.keyboard.press('Escape').catch(() => {});
  }
  console.log(falhas.length ? `FALHAS\n${falhas.join('\n')}` : 'Todas as capturas foram salvas.');
});
