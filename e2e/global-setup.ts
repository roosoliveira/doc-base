import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
export default async function () {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = execSync('pnpm db:seed', { cwd: root, env: { ...process.env, MAIL_DISABLED: '1' }, encoding: 'utf8' });
  const key = out.match(/dbk_[\w-]+/)?.[0];
  if (!key) throw new Error('seed não retornou a chave MCP');
  writeFileSync(path.join(root, 'e2e', '.mcp-key'), key);
}
