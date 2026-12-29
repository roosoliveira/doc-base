/**
 * Empresas, Vínculos, convites, resolução de contexto e operações de plataforma (Super-admin).
 * Funções "system*" usam o pool de sistema; as demais rodam com RLS.
 */
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import {
  systemDb, tenants, memberships, invitations, users, documentTypes, emergencyAccess, documents, images, auditEvents, jobsTable, sql,
  type TenantRole,
} from '@docbase/db';
import { and, eq, isNull, gt, desc, count, sum, inArray } from 'drizzle-orm';
import { DEFAULT_DOCUMENT_TYPES, DEFAULT_QUOTAS, DomainError, forbidden, notFound, conflict, invalid, slugify } from '@docbase/shared';
import type { Ctx, TenantContext } from './context.js';
import { requireAdmin, requireOwner, userId } from './context.js';
import { audit, auditSystem } from './audit.js';
import { sendMail } from './mail.js';
import { enqueue } from './queue.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

// ───────── resolução de contexto ─────────
export interface MyTenant { id: string; slug: string; name: string; role: TenantRole; theme: any; status: string }

export async function listMyTenants(uid: string): Promise<MyTenant[]> {
  const rows = await systemDb().select({ id: tenants.id, slug: tenants.slug, name: tenants.name, role: memberships.role, theme: tenants.theme, status: tenants.status })
    .from(memberships).innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, uid)).orderBy(tenants.name);
  // em carência de exclusão, a Empresa só aparece para o Owner (que pode cancelar)
  return rows.filter((r) => r.status !== 'pending_deletion' || r.role === 'owner') as MyTenant[];
}

/** Monta o TenantContext de um usuário numa Empresa (ou lança forbidden). */
export async function resolveUserContext(uid: string, tenantSlugOrId: string, opts: { ip?: string | null; source?: TenantContext['source'] } = {}): Promise<TenantContext> {
  const db = systemDb();
  const isUuid = /^[0-9a-f-]{36}$/i.test(tenantSlugOrId);
  const [t] = await db.select().from(tenants).where(isUuid ? eq(tenants.id, tenantSlugOrId) : eq(tenants.slug, tenantSlugOrId));
  if (!t) throw notFound('Empresa');
  const [u] = await db.select().from(users).where(eq(users.id, uid));
  if (!u) throw new DomainError('unauthorized', 'Usuário inválido');
  const [m] = await db.select().from(memberships).where(and(eq(memberships.tenantId, t.id), eq(memberships.userId, uid)));
  if (m) {
    const pendingDeletion = t.status === 'pending_deletion' && m.role === 'owner';
    if (t.status !== 'active' && !pendingDeletion) throw forbidden('Empresa suspensa ou em exclusão');
    return { ...(pendingDeletion ? { pendingDeletion: true } : {}), tenantId: t.id, tenantSlug: t.slug, tenantRole: m.role, subject: { type: 'user', userId: uid, name: u.name, isSuperAdmin: u.isSuperAdmin }, ip: opts.ip, source: opts.source ?? 'ui' };
  }
  if (u.isSuperAdmin) {
    const [ea] = await db.select().from(emergencyAccess).where(and(eq(emergencyAccess.tenantId, t.id), eq(emergencyAccess.superAdminId, uid), isNull(emergencyAccess.revokedAt), gt(emergencyAccess.expiresAt, new Date())));
    if (ea) return { tenantId: t.id, tenantSlug: t.slug, tenantRole: 'admin', emergency: true, subject: { type: 'user', userId: uid, name: u.name, isSuperAdmin: true }, ip: opts.ip, source: opts.source ?? 'ui' };
  }
  throw forbidden('Você não pertence a esta Empresa');
}

// ───────── Empresa (dentro do contexto) ─────────
export async function getTenant(c: Ctx) {
  const [t] = await c.tx.select().from(tenants).where(eq(tenants.id, c.tenantId));
  return t;
}

export async function updateTenant(c: Ctx, input: { name?: string; defaultLanguage?: string; theme?: Record<string, string | null | undefined> }) {
  requireAdmin(c);
  const t = await getTenant(c);
  const theme = { ...t.theme } as Record<string, unknown>;
  for (const [k, v] of Object.entries(input.theme ?? {})) { if (v === null) delete theme[k]; else if (v !== undefined) theme[k] = v; }
  await c.tx.update(tenants).set({ name: input.name ?? t.name, defaultLanguage: input.defaultLanguage ?? t.defaultLanguage, theme }).where(eq(tenants.id, c.tenantId));
  await audit(c, 'tenant.updated', 'tenant', c.tenantId, input as any);
  return getTenant(c);
}

// ───────── membros ─────────
export async function listMembers(c: Ctx) {
  return c.tx.select({ id: memberships.id, userId: users.id, name: users.name, email: users.email, image: users.image, role: memberships.role, createdAt: memberships.createdAt })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId)).orderBy(users.name);
}

export async function listInvitations(c: Ctx) {
  requireAdmin(c);
  return c.tx.select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt, createdAt: invitations.createdAt })
    .from(invitations).where(isNull(invitations.acceptedAt)).orderBy(desc(invitations.createdAt));
}

function assertCanGrant(c: Ctx, role: TenantRole) {
  // Owner gerencia Admins/Owners; Admin gerencia membros
  if ((role === 'owner' || role === 'admin') && c.tenantRole !== 'owner') throw forbidden('Apenas o Owner concede papéis de Owner/Admin');
}

export async function invite(c: Ctx, email: string, role: "owner" | "admin" | "member") {
  requireAdmin(c);
  assertCanGrant(c, role);
  email = email.toLowerCase().trim();
  await checkUserQuota(c.tenantId, 1);
  const existing = await systemDb().select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing[0]) {
    const [m] = await c.tx.select().from(memberships).where(eq(memberships.userId, existing[0].id));
    if (m) throw conflict('Usuário já é membro');
  }
  const token = randomBytes(24).toString('base64url');
  const id = randomUUID();
  await c.tx.insert(invitations).values({ id, tenantId: c.tenantId, email, role, tokenHash: sha(token), invitedBy: userId(c), expiresAt: new Date(Date.now() + 7 * 864e5) });
  const t = await getTenant(c);
  const url = `${process.env.APP_URL}/convite/${token}`;
  await sendMail(email, `Convite para ${t.name} no DocBase`, `Você foi convidado(a) para a Empresa "${t.name}" no DocBase.\n\nAceite o convite: ${url}\n\nO link expira em 7 dias.`);
  await audit(c, 'member.invited', 'invitation', id, { email, role });
  return { id, email, role, ...(process.env.NODE_ENV !== 'production' ? { devToken: token } : {}) };
}

export async function revokeInvitation(c: Ctx, id: string) {
  requireAdmin(c);
  await c.tx.delete(invitations).where(eq(invitations.id, id));
  await audit(c, 'member.invitation_revoked', 'invitation', id);
}

/** Informações públicas de um convite (tela de aceite) */
export async function peekInvitation(token: string) {
  const [inv] = await systemDb().select({ email: invitations.email, role: invitations.role, tenantName: tenants.name, expiresAt: invitations.expiresAt, acceptedAt: invitations.acceptedAt })
    .from(invitations).innerJoin(tenants, eq(tenants.id, invitations.tenantId)).where(eq(invitations.tokenHash, sha(token)));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Convite');
  return inv;
}

export async function acceptInvitation(uid: string, token: string) {
  const db = systemDb();
  const [inv] = await db.select().from(invitations).where(eq(invitations.tokenHash, sha(token)));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Convite');
  const [u] = await db.select().from(users).where(eq(users.id, uid));
  if (u.email.toLowerCase() !== inv.email.toLowerCase()) throw forbidden('Este convite é para outro e-mail');
  await db.transaction(async (tx) => {
    await tx.insert(memberships).values({ tenantId: inv.tenantId, userId: uid, role: inv.role }).onConflictDoNothing();
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id));
  });
  await auditSystem({ tenantId: inv.tenantId, actorType: 'user', actorId: uid, action: 'member.joined', resourceType: 'user', resourceId: uid, data: { role: inv.role } });
  const [t] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, inv.tenantId));
  return { tenantSlug: t.slug };
}

export async function updateMemberRole(c: Ctx, memberUserId: string, role: "owner" | "admin" | "member") {
  requireAdmin(c);
  const [m] = await c.tx.select().from(memberships).where(eq(memberships.userId, memberUserId));
  if (!m) throw notFound('Membro');
  assertCanGrant(c, role);
  assertCanGrant(c, m.role);
  if (m.role === 'owner' && role !== 'owner') await assertNotLastOwner(c);
  await c.tx.update(memberships).set({ role }).where(eq(memberships.id, m.id));
  await audit(c, 'member.role_changed', 'user', memberUserId, { from: m.role, to: role });
}

export async function removeMember(c: Ctx, memberUserId: string) {
  requireAdmin(c);
  const [m] = await c.tx.select().from(memberships).where(eq(memberships.userId, memberUserId));
  if (!m) throw notFound('Membro');
  assertCanGrant(c, m.role);
  if (m.role === 'owner') await assertNotLastOwner(c);
  await c.tx.delete(memberships).where(eq(memberships.id, m.id));
  await c.tx.execute(sql`delete from group_members where user_id = ${memberUserId}`);
  await c.tx.execute(sql`delete from access_rules where principal_type = 'user' and principal_id = ${memberUserId}`);
  await audit(c, 'member.removed', 'user', memberUserId);
}

async function assertNotLastOwner(c: Ctx) {
  const [{ n }] = await c.tx.select({ n: count() }).from(memberships).where(eq(memberships.role, 'owner'));
  if (Number(n) <= 1) throw invalid('A Empresa precisa de ao menos um Owner');
}

// ───────── quotas ─────────
export async function tenantQuotas(tenantId: string) {
  const [t] = await systemDb().select({ quotas: tenants.quotas }).from(tenants).where(eq(tenants.id, tenantId));
  return { ...DEFAULT_QUOTAS, ...(t?.quotas ?? {}) };
}
export async function checkUserQuota(tenantId: string, adding: number) {
  const q = await tenantQuotas(tenantId);
  const [{ n }] = await systemDb().select({ n: count() }).from(memberships).where(eq(memberships.tenantId, tenantId));
  if (Number(n) + adding > q.maxUsers) throw new DomainError('quota_exceeded', `Limite de ${q.maxUsers} usuários atingido`);
}
export async function checkDocumentQuota(tenantId: string) {
  const q = await tenantQuotas(tenantId);
  const [{ n }] = await systemDb().select({ n: count() }).from(documents).where(eq(documents.tenantId, tenantId));
  if (Number(n) + 1 > q.maxDocuments) throw new DomainError('quota_exceeded', `Limite de ${q.maxDocuments} documentos atingido`);
}
export async function checkStorageQuota(tenantId: string, addingBytes: number) {
  const q = await tenantQuotas(tenantId);
  const [{ s }] = await systemDb().select({ s: sum(images.sizeBytes) }).from(images).where(eq(images.tenantId, tenantId));
  if (Number(s ?? 0) + addingBytes > q.maxStorageMb * 1024 * 1024) throw new DomainError('quota_exceeded', `Limite de armazenamento (${q.maxStorageMb} MB) atingido`);
}

// ───────── Plataforma (Super-admin) ─────────
export async function assertSuperAdmin(uid: string) {
  const [u] = await systemDb().select({ s: users.isSuperAdmin }).from(users).where(eq(users.id, uid));
  if (!u?.s) throw forbidden('Apenas Super-admin');
}

/** Cria Empresa e vincula/convida o Owner (D1: plataforma gerenciada) */
export async function systemCreateTenant(actorId: string | null, input: { name: string; slug?: string; ownerEmail: string }) {
  const db = systemDb();
  const slug = input.slug ?? slugify(input.name);
  const [dup] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug));
  if (dup) throw conflict('Slug de Empresa já existe');
  const id = randomUUID();
  const email = input.ownerEmail.toLowerCase().trim();
  let devToken: string | undefined;
  await db.transaction(async (tx) => {
    await tx.insert(tenants).values({ id, slug, name: input.name, quotas: {} });
    await tx.insert(documentTypes).values(DEFAULT_DOCUMENT_TYPES.map((t) => ({ tenantId: id, key: t.key, name: t.name, description: t.description, icon: t.icon })));
    const [u] = await tx.select().from(users).where(eq(users.email, email));
    if (u) await tx.insert(memberships).values({ tenantId: id, userId: u.id, role: 'owner' });
    else {
      const token = randomBytes(24).toString('base64url');
      devToken = token;
      await tx.insert(invitations).values({ tenantId: id, email, role: 'owner', tokenHash: sha(token), invitedBy: actorId, expiresAt: new Date(Date.now() + 14 * 864e5) });
      await sendMail(email, `Sua Empresa "${input.name}" no DocBase`, `Você é o Owner da Empresa "${input.name}" no DocBase.\n\nAtive o acesso: ${process.env.APP_URL}/convite/${token}`);
    }
  });
  await auditSystem({ tenantId: id, actorType: actorId ? 'super_admin' : 'system', actorId, action: 'tenant.created', resourceType: 'tenant', resourceId: id, data: { name: input.name, ownerEmail: email } });
  return { id, slug, name: input.name, ...(devToken && process.env.NODE_ENV !== 'production' ? { devToken } : {}) };
}

export async function systemListTenants() {
  const r = await systemDb().execute(sql`
    select t.id, t.slug, t.name, t.status, t.quotas, t.created_at as "createdAt", t.deletion_scheduled_at as "deletionScheduledAt",
      (select count(*) from memberships m where m.tenant_id = t.id)::int as users,
      (select count(*) from documents d where d.tenant_id = t.id)::int as documents,
      (select coalesce(sum(size_bytes),0) from images i where i.tenant_id = t.id)::bigint as "storageBytes",
      (select count(*) from audit_events a where a.tenant_id = t.id and a.action = 'mcp.read' and a.created_at > now() - interval '30 days')::int as "mcpReads30d"
    from tenants t order by t.created_at desc`);
  return (r.rows as any[]).map((t) => ({ ...t, storageBytes: Number(t.storageBytes ?? 0),
    createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : null,
    deletionScheduledAt: t.deletionScheduledAt ? new Date(t.deletionScheduledAt).toISOString() : null }));
}

export async function systemSetTenantStatus(actorId: string, tenantId: string, status: 'active' | 'suspended') {
  await systemDb().update(tenants).set({ status }).where(eq(tenants.id, tenantId));
  await auditSystem({ tenantId, actorType: 'super_admin', actorId, action: `tenant.${status === 'active' ? 'reactivated' : 'suspended'}`, resourceType: 'tenant', resourceId: tenantId });
}

export async function systemSetQuotas(actorId: string, tenantId: string, quotas: Record<string, number>) {
  await systemDb().update(tenants).set({ quotas }).where(eq(tenants.id, tenantId));
  await auditSystem({ tenantId, actorType: 'super_admin', actorId, action: 'tenant.quotas_changed', resourceType: 'tenant', resourceId: tenantId, data: quotas });
}

/** D35: exclusão com carência de 30 dias (depois o job purge_tenants expurga tudo) */
export async function scheduleTenantDeletion(actor: { type: 'super_admin' | 'user'; id: string }, tenantId: string) {
  const when = new Date(Date.now() + 30 * 864e5);
  await systemDb().update(tenants).set({ status: 'pending_deletion', deletionScheduledAt: when }).where(eq(tenants.id, tenantId));
  // exportação completa disponibilizada ao Owner durante a carência
  const exportJobId = randomUUID();
  await systemDb().insert(jobsTable).values({ id: exportJobId, tenantId, kind: 'export_tenant', requestedBy: actor.id });
  await enqueue('export_tenant', { jobId: exportJobId, tenantId, userId: actor.id });
  await auditSystem({ tenantId, actorType: actor.type, actorId: actor.id, action: 'tenant.deletion_scheduled', resourceType: 'tenant', resourceId: tenantId, data: { purgeAt: when.toISOString(), exportJobId } });
  return { purgeAt: when, exportJobId };
}
export async function cancelTenantDeletion(actorId: string, tenantId: string) {
  await systemDb().update(tenants).set({ status: 'active', deletionScheduledAt: null }).where(eq(tenants.id, tenantId));
  await auditSystem({ tenantId, actorType: 'super_admin', actorId, action: 'tenant.deletion_cancelled', resourceType: 'tenant', resourceId: tenantId });
}
/** Owner solicita exclusão da própria Empresa */
/** Owner cancela a própria exclusão durante a carência de 30 dias */
export async function cancelOwnTenantDeletion(c: Ctx) {
  requireOwner(c);
  const t = await getTenant(c);
  if (t.status !== 'pending_deletion') throw invalid('A Empresa não está em exclusão');
  await systemDb().update(tenants).set({ status: 'active', deletionScheduledAt: null }).where(eq(tenants.id, c.tenantId));
  await auditSystem({ tenantId: c.tenantId, actorType: 'user', actorId: userId(c), action: 'tenant.deletion_cancelled', resourceType: 'tenant', resourceId: c.tenantId });
}

/** Plataforma: acessos emergenciais (todas as Empresas) */
export async function systemListEmergencyAccess(actorId: string) {
  await assertSuperAdmin(actorId);
  return (await systemDb().execute(sql`select e.id, e.tenant_id as "tenantId", t.name as "tenantName", t.slug as "tenantSlug", e.super_admin_id as "superAdminId", u.name as "superAdminName",
      e.reason, e.expires_at as "expiresAt", e.revoked_at as "revokedAt", e.created_at as "createdAt",
      (e.revoked_at is null and e.expires_at > now()) as active
    from emergency_access e join tenants t on t.id = e.tenant_id left join users u on u.id = e.super_admin_id
    order by e.created_at desc limit 200`)).rows;
}

export async function requestOwnTenantDeletion(c: Ctx) {
  requireOwner(c);
  return scheduleTenantDeletion({ type: 'user', id: userId(c) }, c.tenantId);
}

// ───────── Acesso Emergencial ─────────
export async function requestEmergencyAccess(superAdminId: string, tenantId: string, reason: string, hours: number) {
  await assertSuperAdmin(superAdminId);
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + hours * 3600e3);
  await systemDb().insert(emergencyAccess).values({ id, tenantId, superAdminId, reason, expiresAt });
  await auditSystem({ tenantId, actorType: 'super_admin', actorId: superAdminId, action: 'emergency_access.granted', resourceType: 'emergency_access', resourceId: id, data: { reason, expiresAt: expiresAt.toISOString() } });
  return { id, expiresAt };
}
export async function revokeEmergencyAccessSystem(actorId: string, id: string) {
  const [ea] = await systemDb().update(emergencyAccess).set({ revokedAt: new Date() }).where(eq(emergencyAccess.id, id)).returning();
  if (ea) await auditSystem({ tenantId: ea.tenantId, actorType: 'super_admin', actorId, action: 'emergency_access.revoked', resourceType: 'emergency_access', resourceId: id });
}
/** Visível ao Owner: acessos emergenciais na própria Empresa */
export async function listEmergencyAccess(c: Ctx) {
  requireAdmin(c);
  const rows = await c.tx.select({ id: emergencyAccess.id, superAdminId: emergencyAccess.superAdminId, reason: emergencyAccess.reason, expiresAt: emergencyAccess.expiresAt, revokedAt: emergencyAccess.revokedAt, createdAt: emergencyAccess.createdAt })
    .from(emergencyAccess).orderBy(desc(emergencyAccess.createdAt));
  // super-admins não são membros (RLS de users): nome via pool de sistema, só para quem acessou esta Empresa
  const ids = [...new Set(rows.map((r) => r.superAdminId))];
  const names = ids.length ? await systemDb().select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
  return rows.map((r) => ({ ...r, superAdminName: names.find((n) => n.id === r.superAdminId)?.name ?? null }));
}
/** Owner pode revogar um acesso emergencial na sua Empresa */
export async function revokeEmergencyAccessByOwner(c: Ctx, id: string) {
  requireOwner(c);
  await c.tx.update(emergencyAccess).set({ revokedAt: new Date() }).where(eq(emergencyAccess.id, id));
  await audit(c, 'emergency_access.revoked', 'emergency_access', id);
}

export interface PlatformAuditFilter { tenantId?: string | 'platform' | null; action?: string; before?: number; limit?: number }

/** Auditoria da Plataforma: todas as Empresas (tenantId vazio), só eventos da Plataforma ('platform') ou uma Empresa; paginação por cursor (before = id) */
export async function systemAuditEvents(f: PlatformAuditFilter = {}) {
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  const conds = [sql`true`];
  if (f.tenantId === 'platform') conds.push(sql`a.tenant_id is null`);
  else if (f.tenantId) conds.push(sql`a.tenant_id = ${f.tenantId}`);
  if (f.action) conds.push(sql`a.action like ${f.action + '%'}`);
  if (f.before) conds.push(sql`a.id < ${f.before}`);
  const r = await systemDb().execute(sql`
    select a.id::int as id, a.tenant_id as "tenantId", t.name as "tenantName", t.slug as "tenantSlug", a.actor_type as "actorType", a.actor_id as "actorId",
      coalesce(u.name, sa.name) as "actorName", a.action, a.resource_type as "resourceType", a.resource_id as "resourceId", a.data, a.ip, a.created_at as "createdAt"
    from audit_events a
    left join tenants t on t.id = a.tenant_id
    left join users u on a.actor_type <> 'service_account' and u.id = a.actor_id
    left join service_accounts sa on a.actor_type = 'service_account' and sa.id::text = a.actor_id
    where ${sql.join(conds, sql` and `)}
    order by a.id desc limit ${limit + 1}`);
  const rows = r.rows as any[];
  const items = rows.slice(0, limit).map((x) => ({ ...x, createdAt: new Date(x.createdAt).toISOString() }));
  return { items, nextBefore: rows.length > limit ? items[items.length - 1].id : null };
}
