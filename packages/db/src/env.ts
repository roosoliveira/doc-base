import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Carrega o .env da raiz do monorepo (sem dependências). */
export function config() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const p = join(dir, '.env');
    if (existsSync(p) && existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      for (const line of readFileSync(p, 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
      return;
    }
    dir = resolve(dir, '..');
  }
}
export { dirname };
