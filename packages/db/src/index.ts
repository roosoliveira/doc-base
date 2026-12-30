import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import * as schema from './schema.js';

export * from './schema.js';
export { schema };
export { sql } from 'drizzle-orm';

export type Db = NodePgDatabase<typeof schema>;
/** Transação já configurada com o contexto da Empresa (RLS ativo). */
export type TenantTx = Parameters<Parameters<Db['transaction']>[0]>[0];

export type SubjectType = 'user' | 'service_account' | 'public';
export type TenantRole = 'owner' | 'admin' | 'member' | 'none';

export interface DbContext {
  tenantId: string;
  subjectType: SubjectType;
  subjectId: string | null;
  tenantRole: TenantRole;
  scopeSpaces?: string[];
}

let appPool: pg.Pool | null = null;
let ownerPool: pg.Pool | null = null;
let appDb: Db | null = null;
let ownerDb: Db | null = null;

/**
 * DATABASE_APP_URL explícita, ou derivada da DATABASE_OWNER_URL trocando o usuário por `docbase_app`
 * (senha em DATABASE_APP_PASSWORD) — útil em hospedagens que só expõem a URL do dono (Render).
 */
export function appUrlFromEnv(): string | undefined {
  if (process.env.DATABASE_APP_URL) return process.env.DATABASE_APP_URL;
  const owner = process.env.DATABASE_OWNER_URL;
  if (!owner) return undefined;
  const u = new URL(owner);
  u.username = 'docbase_app';
  u.password = encodeURIComponent(process.env.DATABASE_APP_PASSWORD ?? 'docbase_app');
  return u.toString();
}

/** Papel de uma URL sem o sufixo do projeto do pooler do Supabase (`docbase_app.<ref>` → `docbase_app`). */
const roleOf = (url: string) => decodeURIComponent(new URL(url).username).split('.')[0];

/**
 * A conexão de conteúdo precisa ser um papel sem BYPASSRLS, diferente do dono. Com o usuário do dono
 * (ex.: `postgres.<ref>` copiado do Supabase), o RLS é ignorado se a senha bater, ou toda
 * transação de Empresa falha com "password authentication failed" se não bater.
 */
export function assertDistinctRoles(appUrl: string, ownerUrl: string) {
  const app = roleOf(appUrl);
  if (app === roleOf(ownerUrl)) {
    throw new Error(`DATABASE_APP_URL usa o mesmo usuário da DATABASE_OWNER_URL ("${app}"). Use docbase_app (no pooler do Supabase: docbase_app.<ref>).`);
  }
}

export function configureDb(opts: { appUrl?: string; ownerUrl?: string } = {}) {
  const appUrl = opts.appUrl ?? appUrlFromEnv();
  const ownerUrl = opts.ownerUrl ?? process.env.DATABASE_OWNER_URL;
  if (!appUrl || !ownerUrl) throw new Error('DATABASE_APP_URL e DATABASE_OWNER_URL são obrigatórias');
  assertDistinctRoles(appUrl, ownerUrl);
  appPool = new pg.Pool({ connectionString: appUrl, max: 20 });
  ownerPool = new pg.Pool({ connectionString: ownerUrl, max: 10 });
  appDb = drizzle(appPool, { schema });
  ownerDb = drizzle(ownerPool, { schema });
}

function ensure() {
  if (!appDb || !ownerDb) configureDb();
}

/**
 * Executa `fn` numa transação com papel `docbase_app` (sem BYPASSRLS) e o contexto
 * da Empresa definido com set_config(..., is_local=true). Toda operação de conteúdo passa por aqui.
 */
export async function withTenant<T>(ctx: DbContext, fn: (tx: TenantTx) => Promise<T>): Promise<T> {
  ensure();
  return appDb!.transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('app.tenant_id', ${ctx.tenantId}, true),
      set_config('app.subject_type', ${ctx.subjectType}, true),
      set_config('app.subject_id', ${ctx.subjectId ?? ''}, true),
      set_config('app.tenant_role', ${ctx.tenantRole}, true),
      set_config('app.scope_spaces', ${'{' + (ctx.scopeSpaces ?? []).join(',') + '}'}, true)`);
    return fn(tx);
  });
}

/** Banco com papel dono (ignora RLS). Apenas para auth, OAuth, super-admin e jobs de sistema. */
export function systemDb(): Db {
  ensure();
  return ownerDb!;
}

export async function closeDb() {
  await Promise.all([appPool?.end(), ownerPool?.end()]);
  appPool = ownerPool = null;
  appDb = ownerDb = null;
}
