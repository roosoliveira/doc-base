import { randomUUID } from 'node:crypto';
import { systemDb, users, memberships, sql } from '@docbase/db';
import { tenants as T, run, type TenantContext, jobs, queue, storage } from '../src/index.js';
import { resolveUserContext } from '../src/tenants.js';

let registered = false;
export async function bootstrap() {
  if (!registered) { jobs.registerAllInline(); registered = true; await storage.ensureBucket(); }
}

export async function createUser(name: string, opts: { superAdmin?: boolean } = {}) {
  const id = randomUUID();
  await systemDb().insert(users).values({ id, name, email: `${name.toLowerCase().replace(/\s+/g, '.')}.${id.slice(0, 6)}@test.local`, emailVerified: true, isSuperAdmin: opts.superAdmin ?? false });
  return id;
}

export async function createTenant(name: string, ownerId: string) {
  const [u] = (await systemDb().execute(sql`select email from users where id = ${ownerId}`)).rows as any[];
  return T.systemCreateTenant(null, { name, slug: `${name.toLowerCase().replace(/\s+/g, '-')}-${randomUUID().slice(0, 6)}`, ownerEmail: u.email });
}

export async function addMember(tenantId: string, userId: string, role: 'owner' | 'admin' | 'member' = 'member') {
  await systemDb().insert(memberships).values({ tenantId, userId, role });
}

export const ctxFor = (userId: string, tenantId: string) => resolveUserContext(userId, tenantId);
export const as = <R>(c: TenantContext, fn: Parameters<typeof run<R>>[1]) => run(c, fn);
export const drain = () => queue.drainInlineJobs();
