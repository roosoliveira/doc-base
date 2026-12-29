// Lista as chaves i18n usadas no código (t('...'), $t('...'), i18n.global.t('...')) e compara com um locale.
// Uso: node scripts/i18n-keys.mjs [locale]   (chaves dinâmicas com template `${}` são listadas à parte)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (!p.includes('i18n/locales')) walk(p); } else if (/\.(vue|ts)$/.test(f)) files.push(p); } })(root);
const keys = new Set(); const dyn = new Set();
const re = /(?:(?<![\w.])\$?t|global\.t|(?<![\w.])te)\(\s*(['"`])([^'"`]+?)\1/g;
for (const f of files) { const s = readFileSync(f, 'utf8'); for (const m of s.matchAll(re)) { (m[1] === '`' && m[2].includes('${') ? dyn : keys).add(m[2]); } }
const extra = process.argv.includes('--extra');
const locale = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
if (!locale) { console.log([...keys].sort().join('\n')); console.log('\n# dynamic'); console.log([...dyn].sort().join('\n')); process.exit(0); }
const { default: msgs } = await import(pathToFileURL(join(root, 'i18n/locales', `${locale}.ts`)).href);
const get = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
const missing = [...keys].filter((k) => typeof get(msgs, k) !== 'string' && typeof get(msgs, k) !== 'function');
const missingDyn = [...dyn].filter((k) => !k.startsWith('${')).filter((k) => { const base = k.split('${')[0].replace(/\.$/, ''); const v = get(msgs, base); return !v || typeof v !== 'object'; });
console.log(`${keys.size} chaves, ${missing.length} faltando em ${locale}`); missing.sort().forEach((k) => console.log('  - ' + k));
if (missingDyn.length) { console.log('dinâmicas sem objeto base:'); missingDyn.forEach((k) => console.log('  - ' + k)); }
process.exit(missing.length || missingDyn.length ? 1 : 0);
