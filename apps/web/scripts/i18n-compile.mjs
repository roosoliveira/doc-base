// Verifica se todas as mensagens dos locales compilam no vue-i18n (sintaxe de {}, |, @).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { baseCompile } = require(require.resolve('@intlify/message-compiler', { paths: [require.resolve('vue-i18n')] }));
const root = fileURLToPath(new URL('../src/i18n/locales/', import.meta.url));
let bad = 0;
for (const loc of ['pt-BR', 'en', 'es']) {
  const { default: m } = await import(pathToFileURL(join(root, loc + '.ts')).href);
  const walk = (o, p) => { for (const [k, v] of Object.entries(o)) { const key = p ? p + '.' + k : k; if (v && typeof v === 'object') walk(v, key); else if (typeof v === 'string') { const errs = []; baseCompile(v, { onError: (e) => errs.push(e.message) }); if (errs.length) { bad++; console.log(loc, key, errs.join('; ')); } } } };
  walk(m, '');
}
console.log(bad ? bad + ' mensagens com erro' : 'todas as mensagens compilam');
process.exit(bad ? 1 : 0);
