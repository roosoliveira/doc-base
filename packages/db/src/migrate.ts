import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertDistinctRoles } from './index.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

/** Falha cedo com uma mensagem clara (sem expor a senha) quando a URL não é postgres://usuario:senha@host:porta/banco. */
function assertPostgresUrl(name: string, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} não é uma URL válida (esperado postgres://usuario:senha@host:porta/banco)`);
  }
  const host = url.hostname;
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !host.includes('.') && host !== 'localhost') {
    throw new Error(
      `${name} inválida: protocolo "${url.protocol}", host "${host}". Esperado postgres://usuario:senha@host:porta/banco ` +
        '— sem "https://" no host e com caracteres especiais da senha codificados (ex.: @ → %40, # → %23).',
    );
  }
}

export async function migrate(ownerUrl = process.env.DATABASE_OWNER_URL!) {
  // sem URL o pg cai em localhost:5432 e o erro (ECONNREFUSED) esconde a causa
  if (!ownerUrl) throw new Error('DATABASE_OWNER_URL não definida');
  assertPostgresUrl('DATABASE_OWNER_URL', ownerUrl);
  // falha o deploy aqui, antes de a API subir respondendo 500 em toda rota de Empresa
  if (process.env.DATABASE_APP_URL) assertDistinctRoles(process.env.DATABASE_APP_URL, ownerUrl);
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE TABLE IF NOT EXISTS _migrations (name text primary key, applied_at timestamptz not null default now())`);
    const done = new Set((await client.query('select name from _migrations')).rows.map((r) => r.name));
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const body = readFileSync(join(dir, f), 'utf8').replaceAll('--> statement-breakpoint', '');
      await client.query('BEGIN');
      try {
        await client.query(body);
        await client.query('insert into _migrations(name) values ($1)', [f]);
        await client.query('COMMIT');
        console.log(`migração aplicada: ${f}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`falha em ${f}: ${(e as Error).message}`);
      }
    }
    // a migração cria docbase_app com senha de dev; aplica a senha configurada
    // (DATABASE_APP_PASSWORD ou a que está na própria DATABASE_APP_URL)
    const appPassword = process.env.DATABASE_APP_PASSWORD
      ?? (process.env.DATABASE_APP_URL ? decodeURIComponent(new URL(process.env.DATABASE_APP_URL).password) : '');
    if (appPassword) {
      const { rows } = await client.query(`select format('ALTER ROLE docbase_app PASSWORD %L', $1::text) as q`, [appPassword]);
      await client.query(rows[0].q);
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { config } = await import('./env.js');
  config();
  await migrate();
}
