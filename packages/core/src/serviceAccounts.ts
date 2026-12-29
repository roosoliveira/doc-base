/** Contas de Serviço e Chaves de API (D30): escopo de Espaços, capacidade, expiração, rotação */
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { serviceAccounts, apiKeys, spaces, systemDb, tenants } from '@docbase/db';
import { and, eq, isNull, desc, inArray, sql } from 'drizzle-orm';
import { notFound, invalid, DomainError } from '@docbase/shared';
import type { Ctx, TenantContext } from './context.js';
import { requireAdmin, actingUserId } from './context.js';
import { audit } from './audit.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export async function listServiceAccounts(c: Ctx) {
  requireAdmin(c);
  const sas = await c.tx.select().from(serviceAccounts).orderBy(desc(serviceAccounts.createdAt));
  const keys = await c.tx.select({ id: apiKeys.id, serviceAccountId: apiKeys.serviceAccountId, name: apiKeys.name, prefix: apiKeys.prefix, capability: apiKeys.capability, spaceIds: apiKeys.spaceIds, expiresAt: apiKeys.expiresAt, revokedAt: apiKeys.revokedAt, lastUsedAt: apiKeys.lastUsedAt, createdAt: apiKeys.createdAt }).from(apiKeys).orderBy(desc(apiKeys.createdAt));
  return sas.map((s) => ({ ...s, keys: keys.filter((k) => k.serviceAccountId === s.id) }));
}

export async function createServiceAccount(c: Ctx, input: { name: string; description?: string | null }) {
  requireAdmin(c);
  const id = randomUUID();
  await c.tx.insert(serviceAccounts).values({ id, tenantId: c.tenantId, name: input.name, description: input.description ?? null, createdBy: actingUserId(c) });
  await audit(c, 'service_account.created', 'service_account', id, input);
  return (await c.tx.select().from(serviceAccounts).where(eq(serviceAccounts.id, id)))[0];
}

export async function updateServiceAccount(c: Ctx, id: string, input: { name?: string; description?: string | null }) {
  requireAdmin(c);
  const [sa] = await c.tx.select().from(serviceAccounts).where(eq(serviceAccounts.id, id));
  if (!sa) throw notFound('Conta de Serviço');
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (Object.keys(patch).length) await c.tx.update(serviceAccounts).set(patch).where(eq(serviceAccounts.id, id));
  await audit(c, 'service_account.updated', 'service_account', id, { from: { name: sa.name, description: sa.description }, to: input });
  return (await c.tx.select().from(serviceAccounts).where(eq(serviceAccounts.id, id)))[0];
}

export async function setServiceAccountDisabled(c: Ctx, id: string, disabled: boolean) {
  requireAdmin(c);
  await c.tx.update(serviceAccounts).set({ disabledAt: disabled ? new Date() : null }).where(eq(serviceAccounts.id, id));
  await audit(c, disabled ? 'service_account.disabled' : 'service_account.enabled', 'service_account', id);
}

export async function deleteServiceAccount(c: Ctx, id: string) {
  requireAdmin(c);
  await c.tx.delete(serviceAccounts).where(eq(serviceAccounts.id, id));
  await c.tx.execute(sql`delete from access_rules where principal_type = 'service_account' and principal_id = ${id}`);
  await audit(c, 'service_account.deleted', 'service_account', id);
}

/** Gera a chave. O segredo é exibido UMA vez; guardamos só o hash. Formato: dbk_<prefix>_<secret> */
export async function createApiKey(c: Ctx, serviceAccountId: string, input: { name: string; capability: 'read' | 'read_propose'; spaceIds: string[]; expiresInDays?: number | null }) {
  requireAdmin(c);
  const [sa] = await c.tx.select().from(serviceAccounts).where(eq(serviceAccounts.id, serviceAccountId));
  if (!sa) throw notFound('Conta de Serviço');
  const found = await c.tx.select({ id: spaces.id }).from(spaces).where(inArray(spaces.id, input.spaceIds));
  if (found.length !== new Set(input.spaceIds).size) throw invalid('Espaço inválido no escopo');
  const prefix = randomBytes(4).toString('hex');
  const secret = randomBytes(24).toString('base64url');
  const key = `dbk_${prefix}_${secret}`;
  const id = randomUUID();
  await c.tx.insert(apiKeys).values({ id, tenantId: c.tenantId, serviceAccountId, name: input.name, prefix, keyHash: sha(key), capability: input.capability, spaceIds: input.spaceIds, expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 864e5) : null });
  await audit(c, 'api_key.created', 'api_key', id, { serviceAccountId, capability: input.capability, spaceIds: input.spaceIds });
  return { id, key, prefix, capability: input.capability, spaceIds: input.spaceIds };
}

export async function revokeApiKey(c: Ctx, keyId: string) {
  requireAdmin(c);
  await c.tx.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, keyId));
  await audit(c, 'api_key.revoked', 'api_key', keyId);
}

/** Rotação: emite nova chave com o mesmo escopo e revoga a anterior */
export async function rotateApiKey(c: Ctx, keyId: string) {
  requireAdmin(c);
  const [k] = await c.tx.select().from(apiKeys).where(eq(apiKeys.id, keyId));
  if (!k || k.revokedAt) throw notFound('Chave');
  const days = k.expiresAt ? Math.max(1, Math.round((k.expiresAt.getTime() - k.createdAt.getTime()) / 864e5)) : null;
  const created = await createApiKey(c, k.serviceAccountId, { name: k.name, capability: k.capability, spaceIds: k.spaceIds, expiresInDays: days });
  await c.tx.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, keyId));
  await audit(c, 'api_key.rotated', 'api_key', keyId, { newKeyId: created.id });
  return created;
}

/** Autentica uma Chave de API → contexto da Empresa (uma única Empresa por chave) */
export async function authenticateApiKey(key: string, ip?: string | null): Promise<TenantContext> {
  if (!key.startsWith('dbk_')) throw new DomainError('unauthorized', 'Chave inválida');
  const db = systemDb();
  const [k] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, sha(key)));
  if (!k || k.revokedAt || (k.expiresAt && k.expiresAt < new Date())) throw new DomainError('unauthorized', 'Chave inválida, revogada ou expirada');
  const [sa] = await db.select().from(serviceAccounts).where(eq(serviceAccounts.id, k.serviceAccountId));
  if (!sa || sa.disabledAt) throw new DomainError('unauthorized', 'Conta de Serviço desativada');
  const [t] = await db.select().from(tenants).where(eq(tenants.id, k.tenantId));
  if (!t || t.status !== 'active') throw new DomainError('unauthorized', 'Empresa indisponível');
  await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, k.id));
  return { tenantId: k.tenantId, tenantSlug: t.slug, tenantRole: 'none', subject: { type: 'service_account', serviceAccountId: sa.id, apiKeyId: k.id, capability: k.capability, spaceIds: k.spaceIds }, ip, source: 'mcp' };
}
export { and, isNull };
