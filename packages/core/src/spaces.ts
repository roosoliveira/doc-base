import { randomUUID } from 'node:crypto';
import { spaces, collections, approvalPolicies, documents, type ApprovalStep } from '@docbase/db';
import { and, eq, sql, asc, isNull } from 'drizzle-orm';
import { conflict, notFound, slugify, invalid, MAX_COLLECTION_DEPTH } from '@docbase/shared';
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

// ───────── coleções (aninhadas até MAX_COLLECTION_DEPTH, D8.1) ─────────
/**
 * Coleções visíveis do Espaço (lista plana; a árvore se monta por parentId).
 * Uma Coleção só aparece se o sujeito for Editor+ nela ou se puder ler algum
 * documento publicado na subárvore — não revela que existe algo escondido (D11).
 */
export async function listCollections(c: Ctx, spaceId: string) {
  await requireSpaceRole(c, spaceId, 1);
  const r = await c.tx.execute(sql`
    select col.id, col.space_id as "spaceId", col.parent_id as "parentId", col.depth, col.name, col.description, col.position,
      collection_role(col.id) as level, collection_path(col.id) as path
    from collections col
    where col.space_id = ${spaceId} and collection_role(col.id) >= 1
      and (collection_role(col.id) >= 2 or exists (
        select 1 from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language
        where d.collection_id in (select collection_subtree(col.id)) and d.status = 'active' and v.published_version_id is not null))
    order by col.depth, col.position, col.name`);
  return r.rows as any[];
}

async function getCollectionRow(c: Ctx, id: string) {
  const [col] = await c.tx.select().from(collections).where(eq(collections.id, id));
  if (!col) throw notFound('Coleção');
  return col;
}

/** Ancestrais de uma Coleção, do topo até ela: [{ id, name }] */
export async function collectionTrail(c: Ctx, id: string): Promise<{ id: string; name: string }[]> {
  const r = await c.tx.execute(sql`select c.id, c.name from collection_ancestors(${id}::uuid) a join collections c on c.id = a.id order by a.distance desc`);
  return r.rows as any[];
}

/** Valida que `parentId` pode receber uma Coleção com subárvore de altura `height` (0 = sem filhas) */
async function assertParent(c: Ctx, spaceId: string, parentId: string, height: number, selfId?: string) {
  const parent = await getCollectionRow(c, parentId);
  if (parent.spaceId !== spaceId) throw invalid('A Coleção-pai pertence a outro Espaço');
  if (selfId) {
    const r = await c.tx.execute(sql`select 1 from collection_ancestors(${parentId}::uuid) a where a.id = ${selfId}::uuid`);
    if (r.rows.length) throw invalid('Não é possível mover uma Coleção para dentro dela mesma');
  }
  if (parent.depth + 1 + height > MAX_COLLECTION_DEPTH) throw invalid(`Limite de ${MAX_COLLECTION_DEPTH} níveis de Coleção`);
}

const nextPosition = async (c: Ctx, spaceId: string, parentId: string | null) => {
  const [{ p }] = (await c.tx.execute<{ p: number }>(sql`select coalesce(max(position),0)+1 as p from collections
    where space_id = ${spaceId} and parent_id is not distinct from ${parentId}::uuid`)).rows;
  return Number(p);
};

export async function createCollection(c: Ctx, spaceId: string, input: { name: string; description?: string | null; parentId?: string | null }) {
  requireAdmin(c);
  await requireSpaceRole(c, spaceId, 1);
  const parentId = input.parentId ?? null;
  if (parentId) await assertParent(c, spaceId, parentId, 0);
  const id = randomUUID();
  await c.tx.insert(collections).values({ id, tenantId: c.tenantId, spaceId, parentId, name: input.name, description: input.description ?? null, position: await nextPosition(c, spaceId, parentId) });
  await audit(c, 'collection.created', 'collection', id, { spaceId, parentId, name: input.name });
  return getCollectionRow(c, id);
}

export async function updateCollection(c: Ctx, id: string, input: { name?: string; description?: string | null; position?: number; parentId?: string | null }) {
  requireAdmin(c);
  const col = await getCollectionRow(c, id);
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.position !== undefined) patch.position = input.position;
  if (input.parentId !== undefined && input.parentId !== col.parentId) {
    if (input.parentId) {
      const [{ h }] = (await c.tx.execute<{ h: number }>(sql`select collection_subtree_height(${id}::uuid) as h`)).rows;
      await assertParent(c, col.spaceId, input.parentId, Number(h), id);
    }
    patch.parentId = input.parentId;
    if (input.position === undefined) patch.position = await nextPosition(c, col.spaceId, input.parentId);
  }
  if (Object.keys(patch).length) await c.tx.update(collections).set(patch).where(eq(collections.id, id));
  if (patch.parentId !== undefined) await audit(c, 'collection.moved', 'collection', id, { from: col.parentId, to: patch.parentId as string | null });
  const { parentId: _p, ...rest } = input;
  if (Object.keys(rest).length) await audit(c, 'collection.updated', 'collection', id, rest);
  return getCollectionRow(c, id);
}

/** Exclui a Coleção: subcoleções e documentos sobem para o pai (ou para a raiz do Espaço). Recusa se a Coleção tiver regras de acesso próprias. */
export async function deleteCollection(c: Ctx, id: string) {
  requireAdmin(c);
  const col = await getCollectionRow(c, id);
  // sem isso os documentos subiriam para o pai e perderiam a restrição desta Coleção
  const [{ n }] = (await c.tx.execute<{ n: number }>(sql`select count(*)::int as n from access_rules where resource_type = 'collection' and resource_id = ${id}`)).rows;
  if (Number(n) > 0) throw invalid('Esta Coleção tem regras de acesso próprias. Remova-as antes de excluí-la, para que o conteúdo não fique visível a mais pessoas.');
  const moved = (await c.tx.execute<{ n: number }>(sql`select
    (select count(*)::int from collections where parent_id = ${id}) as cols,
    (select count(*)::int from documents where collection_id = ${id}) as docs`)).rows[0] as any;
  await c.tx.update(collections).set({ parentId: col.parentId }).where(eq(collections.parentId, id));
  await c.tx.update(documents).set({ collectionId: col.parentId }).where(eq(documents.collectionId, id));
  await c.tx.delete(approvalPolicies).where(and(eq(approvalPolicies.resourceType, 'collection'), eq(approvalPolicies.resourceId, id)));
  await c.tx.delete(collections).where(eq(collections.id, id));
  await audit(c, 'collection.deleted', 'collection', id, { parentId: col.parentId, movedCollections: moved.cols, movedDocuments: moved.docs });
  return { movedCollections: moved.cols as number, movedDocuments: moved.docs as number };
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
  // Coleção sem nada visível na subárvore some para quem não edita nela (D11)
  const byId = new Map(cols.map((col: any) => [col.id, col]));
  const keep = new Set<string>(cols.filter((col: any) => col.level >= 2).map((col: any) => col.id));
  for (const d of visible) {
    for (let cur = byId.get(d.collectionId); cur && !keep.has(cur.id); cur = byId.get(cur.parentId)) keep.add(cur.id);
  }
  const shown = cols.filter((col: any) => keep.has(col.id));
  return {
    space,
    collections: shown.map((col: any) => ({ ...col, documents: visible.filter((d) => d.collectionId === col.id) })),
    documents: visible.filter((d) => !d.collectionId || !keep.has(d.collectionId)),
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

/** Política efetiva: Coleção mais próxima com política → Espaço → padrão (1 etapa, 1 aprovação) */
export async function effectivePolicy(c: Ctx, spaceId: string, collectionId: string | null): Promise<ApprovalStep[]> {
  if (collectionId) {
    // a Coleção mais próxima com política própria vence, subindo até o Espaço (D16 + D8.1)
    const r = await c.tx.execute<{ steps: ApprovalStep[] }>(sql`select ap.steps from collection_ancestors(${collectionId}::uuid) a
      join approval_policies ap on ap.resource_type = 'collection' and ap.resource_id = a.id order by a.distance limit 1`);
    if (r.rows[0]) return r.rows[0].steps;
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
