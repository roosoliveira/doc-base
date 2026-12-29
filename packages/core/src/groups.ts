import { randomUUID } from 'node:crypto';
import { groups, groupMembers, users, memberships } from '@docbase/db';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { notFound, invalid } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin } from './context.js';
import { audit } from './audit.js';

export async function listGroups(c: Ctx) {
  return c.tx.select({ id: groups.id, name: groups.name, description: groups.description, externalId: groups.externalId,
    memberCount: sql<number>`(select count(*)::int from group_members gm where gm.group_id = ${groups.id})` }).from(groups).orderBy(groups.name);
}

export async function getGroup(c: Ctx, id: string) {
  const [g] = await c.tx.select().from(groups).where(eq(groups.id, id));
  if (!g) throw notFound('Grupo');
  const members = await c.tx.select({ userId: users.id, name: users.name, email: users.email })
    .from(groupMembers).innerJoin(users, eq(users.id, groupMembers.userId)).where(eq(groupMembers.groupId, id));
  return { ...g, members };
}

export async function createGroup(c: Ctx, input: { name: string; description?: string | null }) {
  requireAdmin(c);
  const id = randomUUID();
  await c.tx.insert(groups).values({ id, tenantId: c.tenantId, name: input.name, description: input.description ?? null });
  await audit(c, 'group.created', 'group', id, { name: input.name });
  return getGroup(c, id);
}

export async function updateGroup(c: Ctx, id: string, input: { name: string; description?: string | null }) {
  requireAdmin(c);
  await c.tx.update(groups).set({ name: input.name, description: input.description ?? null }).where(eq(groups.id, id));
  await audit(c, 'group.updated', 'group', id, input);
  return getGroup(c, id);
}

export async function deleteGroup(c: Ctx, id: string) {
  requireAdmin(c);
  await c.tx.delete(groups).where(eq(groups.id, id));
  await c.tx.execute(sql`delete from access_rules where principal_type = 'group' and principal_id = ${id}`);
  await audit(c, 'group.deleted', 'group', id);
}

export async function setGroupMembers(c: Ctx, id: string, userIds: string[]) {
  requireAdmin(c);
  await getGroup(c, id);
  if (userIds.length) {
    const valid = await c.tx.select({ u: memberships.userId }).from(memberships).where(inArray(memberships.userId, userIds));
    if (valid.length !== new Set(userIds).size) throw invalid('Todos os usuários devem ser membros da Empresa');
  }
  await c.tx.delete(groupMembers).where(eq(groupMembers.groupId, id));
  if (userIds.length) await c.tx.insert(groupMembers).values([...new Set(userIds)].map((u) => ({ tenantId: c.tenantId, groupId: id, userId: u })));
  await audit(c, 'group.members_changed', 'group', id, { userIds });
  return getGroup(c, id);
}
