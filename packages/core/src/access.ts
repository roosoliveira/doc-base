/** Papéis efetivos (calculados pelas funções SQL — fonte única da verdade) e regras de acesso. */
import { randomUUID } from 'node:crypto';
import { accessRules, accessRequests, users, groups, serviceAccounts, spaces, collections, documents } from '@docbase/db';
import { and, eq, sql, desc } from 'drizzle-orm';
import { forbidden, notFound, invalid, levelToRole, ROLE_LEVEL, type SpaceRole } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin, requireWritable, userId } from './context.js';
import { audit } from './audit.js';

export type ResourceType = 'space' | 'collection' | 'document';

export async function spaceRole(c: Ctx, spaceId: string): Promise<number> {
  const r = await c.tx.execute<{ r: number }>(sql`select space_role(${spaceId}::uuid) as r`);
  return Number(r.rows[0].r);
}
export async function collectionRole(c: Ctx, id: string): Promise<number> {
  const r = await c.tx.execute<{ r: number }>(sql`select collection_role(${id}::uuid) as r`);
  return Number(r.rows[0].r);
}
export async function documentRole(c: Ctx, id: string): Promise<number> {
  const r = await c.tx.execute<{ r: number }>(sql`select document_role(${id}::uuid) as r`);
  return Number(r.rows[0].r);
}

/** Exige nível mínimo; recurso invisível ⇒ not_found (não revela existência). */
export async function requireDocRole(c: Ctx, documentId: string, min: number) {
  const r = await documentRole(c, documentId);
  if (r < 1) throw notFound('Documento');
  if (r < min) throw forbidden(min >= 3 ? 'Exige papel de aprovador' : 'Exige papel de editor');
  if (min >= 2) requireWritable(c);
  return r;
}
export async function requireSpaceRole(c: Ctx, spaceId: string, min: number) {
  const r = await spaceRole(c, spaceId);
  if (r < 1) throw notFound('Espaço');
  if (r < min) throw forbidden('Permissão insuficiente no Espaço');
  if (min >= 2) requireWritable(c);
  return r;
}

async function assertResource(c: Ctx, type: ResourceType, id: string) {
  const table = type === 'space' ? spaces : type === 'collection' ? collections : documents;
  const [row] = await c.tx.select({ id: table.id }).from(table).where(eq(table.id, id));
  if (!row) throw notFound();
}

export async function getAccessRules(c: Ctx, type: ResourceType, id: string) {
  requireAdmin(c);
  await assertResource(c, type, id);
  const rules = await c.tx.select().from(accessRules).where(and(eq(accessRules.resourceType, type), eq(accessRules.resourceId, id)));
  const out = [];
  for (const r of rules) {
    let name = r.principalId;
    if (r.principalType === 'user') name = (await c.tx.select({ n: users.name }).from(users).where(eq(users.id, r.principalId)))[0]?.n ?? name;
    if (r.principalType === 'group') name = (await c.tx.select({ n: groups.name }).from(groups).where(eq(groups.id, r.principalId)))[0]?.n ?? name;
    if (r.principalType === 'service_account') name = (await c.tx.select({ n: serviceAccounts.name }).from(serviceAccounts).where(eq(serviceAccounts.id, r.principalId)))[0]?.n ?? name;
    out.push({ principalType: r.principalType, principalId: r.principalId, role: r.role, principalName: name });
  }
  return { resourceType: type, resourceId: id, restricted: type !== 'space' && out.length > 0, rules: out };
}

/**
 * Substitui as regras do recurso. Em Coleção/Documento, lista vazia = sem restrição (herda).
 * Em Espaço, define quem tem acesso e com qual papel.
 */
export async function setAccessRules(c: Ctx, type: ResourceType, id: string, rules: { principalType: 'user' | 'group' | 'service_account'; principalId: string; role: SpaceRole }[]) {
  requireAdmin(c);
  await assertResource(c, type, id);
  if (type === 'space' && rules.some((r) => r.principalType === 'service_account')) throw invalid('Contas de serviço recebem Espaços pelo escopo da Chave de API');
  await c.tx.delete(accessRules).where(and(eq(accessRules.resourceType, type), eq(accessRules.resourceId, id)));
  if (rules.length) {
    await c.tx.insert(accessRules).values(rules.map((r) => ({ id: randomUUID(), tenantId: c.tenantId, resourceType: type, resourceId: id, principalType: r.principalType, principalId: r.principalId, role: r.role })));
  }
  await audit(c, 'access.rules_changed', type, id, { rules });
  return getAccessRules(c, type, id);
}

/** Papel efetivo do sujeito atual (para a UI decidir o que mostrar) */
export async function myRoles(c: Ctx, type: ResourceType, id: string) {
  const level = type === 'space' ? await spaceRole(c, id) : type === 'collection' ? await collectionRole(c, id) : await documentRole(c, id);
  if (level < 1) throw notFound();
  return { level, role: levelToRole(level), canEdit: level >= ROLE_LEVEL.editor && !c.emergency, canApprove: level >= ROLE_LEVEL.approver && !c.emergency };
}

// ───────── pedidos de acesso (nível de Espaço, D11) ─────────
/** Lista Espaços que o usuário NÃO vê, apenas nome, para pedir acesso */
export async function requestableSpaces(c: Ctx) {
  return (await c.tx.execute(sql`select id, name, icon from spaces where archived_at is null and space_role(id) = 0 order by name`)).rows;
}

export async function requestAccess(c: Ctx, spaceId: string, message?: string) {
  const uid = userId(c);
  const r = await c.tx.execute(sql`select id from spaces where id = ${spaceId}`);
  if (!r.rows.length) throw notFound('Espaço');
  const id = randomUUID();
  await c.tx.insert(accessRequests).values({ id, tenantId: c.tenantId, spaceId, userId: uid, message: message ?? null });
  await audit(c, 'access.requested', 'space', spaceId, { message });
  return { id };
}

export async function listAccessRequests(c: Ctx, status: 'pending' | 'all' = 'pending') {
  requireAdmin(c);
  return c.tx.select({ id: accessRequests.id, spaceId: accessRequests.spaceId, spaceName: spaces.name, userId: accessRequests.userId, userName: users.name, userEmail: users.email, message: accessRequests.message, status: accessRequests.status, createdAt: accessRequests.createdAt })
    .from(accessRequests).innerJoin(spaces, eq(spaces.id, accessRequests.spaceId)).innerJoin(users, eq(users.id, accessRequests.userId))
    .where(status === 'pending' ? eq(accessRequests.status, 'pending') : undefined).orderBy(desc(accessRequests.createdAt));
}

export async function decideAccessRequest(c: Ctx, id: string, approve: boolean, role: SpaceRole = 'reader') {
  requireAdmin(c);
  const [req] = await c.tx.select().from(accessRequests).where(eq(accessRequests.id, id));
  if (!req || req.status !== 'pending') throw notFound('Pedido');
  await c.tx.update(accessRequests).set({ status: approve ? 'approved' : 'denied', decidedBy: userId(c), decidedAt: new Date() }).where(eq(accessRequests.id, id));
  if (approve) {
    await c.tx.insert(accessRules).values({ id: randomUUID(), tenantId: c.tenantId, resourceType: 'space', resourceId: req.spaceId, principalType: 'user', principalId: req.userId, role })
      .onConflictDoUpdate({ target: [accessRules.resourceType, accessRules.resourceId, accessRules.principalType, accessRules.principalId], set: { role } });
  }
  await audit(c, approve ? 'access.request_approved' : 'access.request_denied', 'space', req.spaceId, { userId: req.userId, role });
}
