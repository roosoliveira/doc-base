import { randomUUID } from 'node:crypto';
import { spaces, collections, approvalPolicies, documents, type ApprovalStep } from '@docbase/db';
import { and, eq, sql, asc, isNull } from 'drizzle-orm';
import { conflict, notFound, slugify, invalid } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin } from './context.js';
import { audit } from './audit.js';
import { requireSpaceRole, collectionRole } from './access.js';

export const DEFAULT_POLICY: ApprovalStep[] = [{ name: 'Aprovação', userIds: [], groupIds: [], minApprovals: 1 }];

/** Espaços visíveis ao sujeito, com o papel efetivo */
export async function listSpaces(c: Ctx) {
  const r = await c.tx.execute(sql`
    select s.id, s.slug, s.name, s.description, s.icon, s.position, s.public_site as "publicSite", s.archived_at as "archivedAt",
      space_role(s.id) as level,
      (select count(*)::int from documents d where d.space_id = s.id and d.status = 'active') as "documentCount"
    from spaces s where space_role(s.id) >= 1 order by s.position, s.name`);
  return r.rows;
}

export async function getSpace(c: Ctx, id: string) {
  const level = await requireSpaceRole(c, id, 1);
  const [s] = await c.tx.select().from(spaces).where(eq(spaces.id, id));
  return { ...s, level };
}

export async function getSpaceBySlug(c: Ctx, slug: string) {
  const [s] = await c.tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.slug, slug));
  if (!s) throw notFound('Espaço');
  return getSpace(c, s.id);
}

export async function createSpace(c: Ctx, input: { name: string; slug?: string; description?: string | null; icon?: string | null }) {
  requireAdmin(c);
  const slug = input.slug ?? slugify(input.name);
  const [dup] = await c.tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.slug, slug));
  if (dup) throw conflict('Já existe um Espaço com este slug');
  const id = randomUUID();
  await c.tx.insert(spaces).values({ id, tenantId: c.tenantId, slug, name: input.name, description: input.description ?? null, icon: input.icon ?? null });
  await audit(c, 'space.created', 'space', id, { name: input.name });
  return getSpace(c, id);
}

export async function updateSpace(c: Ctx, id: string, input: { name?: string; slug?: string; description?: string | null; icon?: string | null; position?: number }) {
  requireAdmin(c);
  await getSpace(c, id);
  await c.tx.update(spaces).set({ ...input }).where(eq(spaces.id, id));
  await audit(c, 'space.updated', 'space', id, input);
  return getSpace(c, id);
}

export async function archiveSpace(c: Ctx, id: string, archived: boolean) {
  requireAdmin(c);
  await c.tx.update(spaces).set({ archivedAt: archived ? new Date() : null }).where(eq(spaces.id, id));
  await audit(c, archived ? 'space.archived' : 'space.unarchived', 'space', id);
}

export async function deleteSpace(c: Ctx, id: string) {
  requireAdmin(c);
  const [{ n }] = (await c.tx.execute<{ n: number }>(sql`select count(*)::int as n from documents where space_id = ${id} and status <> 'trashed'`)).rows;
  if (n > 0) throw invalid('Esvazie o Espaço (mova ou exclua os documentos) antes de excluí-lo');
  await c.tx.delete(spaces).where(eq(spaces.id, id));
  await audit(c, 'space.deleted', 'space', id);
}

// ───────── coleções ─────────
export async function listCollections(c: Ctx, spaceId: string) {
  await requireSpaceRole(c, spaceId, 1);
  const r = await c.tx.execute(sql`select id, space_id as "spaceId", name, description, position, collection_role(id) as level
    from collections where space_id = ${spaceId} and collection_role(id) >= 1 order by position, name`);
  return r.rows;
}

export async function createCollection(c: Ctx, spaceId: string, input: { name: string; description?: string | null }) {
  requireAdmin(c);
  await requireSpaceRole(c, spaceId, 1);
  const id = randomUUID();
  const [{ p }] = (await c.tx.execute<{ p: number }>(sql`select coalesce(max(position),0)+1 as p from collections where space_id = ${spaceId}`)).rows;
  await c.tx.insert(collections).values({ id, tenantId: c.tenantId, spaceId, name: input.name, description: input.description ?? null, position: Number(p) });
  await audit(c, 'collection.created', 'collection', id, { spaceId, name: input.name });
  return (await c.tx.select().from(collections).where(eq(collections.id, id)))[0];
}

export async function updateCollection(c: Ctx, id: string, input: { name?: string; description?: string | null; position?: number }) {
  requireAdmin(c);
  await c.tx.update(collections).set(input).where(eq(collections.id, id));
  await audit(c, 'collection.updated', 'collection', id, input);
  return (await c.tx.select().from(collections).where(eq(collections.id, id)))[0];
}

export async function deleteCollection(c: Ctx, id: string) {
  requireAdmin(c);
  // documentos voltam para a raiz do Espaço
  await c.tx.update(documents).set({ collectionId: null }).where(eq(documents.collectionId, id));
  await c.tx.delete(collections).where(eq(collections.id, id));
  await audit(c, 'collection.deleted', 'collection', id);
}

// ───────── árvore (navegação lateral) ─────────
export async function spaceTree(c: Ctx, spaceId: string, language?: string) {
  const space = await getSpace(c, spaceId);
  const cols = await listCollections(c, spaceId);
  const docs = (await c.tx.execute(sql`
    select d.id, d.slug, d.collection_id as "collectionId", d.position, d.status, d.review_due_at as "reviewDueAt",
      coalesce(vl.title, vd.title) as title, t.key as "typeKey", t.name as "typeName", t.icon as "typeIcon",
      (vd.published_version_id is not null) as published, (vd.draft_version_id is not null) as "hasDraft",
      vd.published_number as "publishedNumber", document_role(d.id) as level
    from documents d
    join document_variants vd on vd.document_id = d.id and vd.language = d.default_language
    left join document_variants vl on vl.document_id = d.id and vl.language = ${language ?? null}
    join document_types t on t.id = d.type_id
    where d.space_id = ${spaceId} and d.status = 'active'
    order by d.position, title`)).rows as any[];
  // leitores só enxergam documentos já publicados
  const visible = docs.filter((d) => d.published || d.level >= 2);
  return {
    space,
    collections: cols.map((col: any) => ({ ...col, documents: visible.filter((d) => d.collectionId === col.id) })),
    documents: visible.filter((d) => !d.collectionId || !cols.some((col: any) => col.id === d.collectionId)),
  };
}

// ───────── política de aprovação (D16) ─────────
export async function getApprovalPolicy(c: Ctx, type: 'space' | 'collection', id: string) {
  const [p] = await c.tx.select().from(approvalPolicies).where(and(eq(approvalPolicies.resourceType, type), eq(approvalPolicies.resourceId, id)));
  return { resourceType: type, resourceId: id, steps: p?.steps ?? null, inherited: !p };
}

export async function setApprovalPolicy(c: Ctx, type: 'space' | 'collection', id: string, steps: ApprovalStep[] | null) {
  requireAdmin(c);
  await c.tx.delete(approvalPolicies).where(and(eq(approvalPolicies.resourceType, type), eq(approvalPolicies.resourceId, id)));
  if (steps) await c.tx.insert(approvalPolicies).values({ tenantId: c.tenantId, resourceType: type, resourceId: id, steps });
  await audit(c, 'approval_policy.changed', type, id, { steps });
  return getApprovalPolicy(c, type, id);
}

/** Política efetiva: Coleção → Espaço → padrão (1 etapa, 1 aprovação) */
export async function effectivePolicy(c: Ctx, spaceId: string, collectionId: string | null): Promise<ApprovalStep[]> {
  if (collectionId) {
    const p = await getApprovalPolicy(c, 'collection', collectionId);
    if (p.steps) return p.steps;
  }
  const p = await getApprovalPolicy(c, 'space', spaceId);
  return p.steps ?? DEFAULT_POLICY;
}

// ───────── Site Público (D42) ─────────
export async function setPublicSite(c: Ctx, spaceId: string, cfg: { enabled: boolean; slug?: string; domain?: string | null; theme?: any }) {
  requireAdmin(c);
  const s = await getSpace(c, spaceId);
  const slug = cfg.slug ?? s.publicSite?.slug ?? `${s.slug}`;
  await c.tx.update(spaces).set({ publicSite: { enabled: cfg.enabled, slug, domain: cfg.domain ?? null, theme: cfg.theme ?? s.publicSite?.theme ?? {} } }).where(eq(spaces.id, spaceId));
  await audit(c, cfg.enabled ? 'public_site.enabled' : 'public_site.disabled', 'space', spaceId, cfg as any);
  return getSpace(c, spaceId);
}
export { asc, isNull, collectionRole };
