/** Documentos, Traduções, Lixeira, Arquivamento e Backlinks */
import { randomUUID } from 'node:crypto';
import {
  documents, documentVariants, versions, documentTypes, templates, spaces, collections, users, documentViews, tenants, type DocMetadata,
} from '@docbase/db';
import { and, eq, sql, desc, inArray } from 'drizzle-orm';
import { emptyDoc, type PMNode } from '@docbase/shared/editor';
import { toMarkdown, fillPlaceholders } from '@docbase/shared/markdown';
import { notFound, invalid, conflict, slugify, forbidden, LANGUAGES } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin, requireWritable, subjectId, actingUserId } from './context.js';
import { audit } from './audit.js';
import { requireDocRole, requireSpaceRole, collectionRole, documentRole } from './access.js';
import { validateMetadata, getDocumentType } from './types.js';
import { checkDocumentQuota } from './tenants.js';
import { enqueue } from './queue.js';
import { collectionTrail } from './spaces.js';

async function uniqueSlug(c: Ctx, title: string) {
  const base = slugify(title);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    // slug_taken é SECURITY DEFINER: enxerga também documentos invisíveis ao sujeito
    const r = await c.tx.execute<{ t: boolean }>(sql`select slug_taken(${slug}) as t`);
    if (!r.rows[0].t) return slug;
  }
  return `${base}-${randomUUID().slice(0, 8)}`;
}

export interface CreateDocumentInput {
  spaceId: string; collectionId?: string | null; typeId: string; title: string; language?: string;
  templateId?: string; placeholders?: Record<string, string>; ownerId?: string; reviewIntervalDays?: number | null;
  metadata?: DocMetadata; contentJson?: PMNode;
  /** uso interno (propostas de IA) */
  aiProposed?: boolean; proposedByServiceAccountId?: string | null;
}

export async function createDocument(c: Ctx, input: CreateDocumentInput) {
  await requireSpaceRole(c, input.spaceId, 2);
  if (input.collectionId) {
    const [col] = await c.tx.select().from(collections).where(eq(collections.id, input.collectionId));
    if (!col || col.spaceId !== input.spaceId) throw invalid('Coleção não pertence ao Espaço');
    if ((await collectionRole(c, input.collectionId)) < 2) throw forbidden('Exige papel de editor na Coleção');
  }
  await checkDocumentQuota(c.tenantId);
  const [tenant] = await c.tx.select().from(tenants).where(eq(tenants.id, c.tenantId));
  const language = input.language ?? tenant.defaultLanguage;
  if (!LANGUAGES.some((l) => l.code === language)) throw invalid('Idioma não suportado');

  let typeId = input.typeId;
  let content: PMNode = input.contentJson ?? emptyDoc();
  let metadata: DocMetadata = input.metadata ?? {};
  let templateId: string | null = null;
  if (input.templateId) {
    const [tpl] = await c.tx.select().from(templates).where(eq(templates.id, input.templateId));
    if (!tpl || tpl.archivedAt) throw notFound('Template');
    if (tpl.spaceId && tpl.spaceId !== input.spaceId) throw invalid('Template pertence a outro Espaço');
    const [t] = await c.tx.select().from(documentTypes).where(eq(documentTypes.key, tpl.documentTypeKey));
    if (t) typeId = t.id;
    const author = subjectId(c.subject) ? (await c.tx.select({ n: users.name }).from(users).where(eq(users.id, subjectId(c.subject)!)))[0]?.n : undefined;
    content = fillPlaceholders(tpl.contentJson as PMNode, {
      nome_empresa: tenant.name, empresa: tenant.name, titulo: input.title, data: new Date().toLocaleDateString('pt-BR'), autor: author ?? '',
      ...(input.placeholders ?? {}),
    });
    metadata = { ...tpl.metadataDefaults, ...metadata, custom: { ...(tpl.metadataDefaults?.custom ?? {}), ...(metadata.custom ?? {}) } };
    templateId = tpl.id;
  }
  await getDocumentType(c, typeId);
  await validateMetadata(c, typeId, metadata, false);

  const docId = randomUUID(), variantId = randomUUID(), versionId = randomUUID();
  const uid = actingUserId(c);
  const slug = await uniqueSlug(c, input.title);
  await c.tx.insert(documents).values({
    id: docId, tenantId: c.tenantId, spaceId: input.spaceId, collectionId: input.collectionId ?? null, typeId,
    ownerId: input.ownerId ?? uid, slug, defaultLanguage: language,
    reviewIntervalDays: input.reviewIntervalDays ?? null, createdBy: uid, templateId,
  });
  await c.tx.insert(documentVariants).values({ id: variantId, tenantId: c.tenantId, documentId: docId, language, title: input.title, draftVersionId: versionId });
  await c.tx.insert(versions).values({
    id: versionId, tenantId: c.tenantId, documentId: docId, variantId, language, title: input.title, contentJson: content,
    contentMd: toMarkdown(content), metadata, authorId: uid, editorIds: uid ? [uid] : [],
    aiProposed: input.aiProposed ?? false, proposedByServiceAccountId: input.proposedByServiceAccountId ?? null,
  });
  await audit(c, 'document.created', 'document', docId, { title: input.title, spaceId: input.spaceId, templateId, aiProposed: input.aiProposed ?? false });
  return { id: docId, slug, variantId, versionId, language };
}

/** Variante pelo idioma (ou a padrão) */
export async function variantFor(c: Ctx, documentId: string, language?: string | null, opts: { requirePublished?: boolean } = {}) {
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, documentId));
  if (!doc) throw notFound('Documento');
  const vars = await c.tx.select().from(documentVariants).where(eq(documentVariants.documentId, documentId));
  const ok = (x: (typeof vars)[number]) => !opts.requirePublished || !!x.publishedVersionId;
  // tradução ainda não publicada → leitores (e a IA) caem no idioma padrão
  const v = vars.find((x) => x.language === language && ok(x)) ?? vars.find((x) => x.language === doc.defaultLanguage)!;
  return { doc, variant: v, variants: vars, fallback: !!language && v.language !== language };
}

export async function getDocument(c: Ctx, id: string, opts: { language?: string | null; recordView?: boolean } = {}) {
  const level = await requireDocRole(c, id, 1);
  const { doc, variant, variants, fallback } = await variantFor(c, id, opts.language, { requirePublished: level < 2 });
  if (doc.status === 'trashed' && level < 2) throw notFound('Documento');
  const published = variant.publishedVersionId
    ? (await c.tx.select().from(versions).where(eq(versions.id, variant.publishedVersionId)))[0] : null;
  if (!published && level < 2) throw notFound('Documento');
  const draft = level >= 2 && variant.draftVersionId
    ? (await c.tx.select({ id: versions.id, state: versions.state, title: versions.title, updatedAt: versions.updatedAt, aiProposed: versions.aiProposed, submittedAt: versions.submittedAt, editorIds: versions.editorIds })
      .from(versions).where(eq(versions.id, variant.draftVersionId)))[0] ?? null : null;
  const [type] = await c.tx.select().from(documentTypes).where(eq(documentTypes.id, doc.typeId));
  const [space] = await c.tx.select({ id: spaces.id, name: spaces.name, slug: spaces.slug }).from(spaces).where(eq(spaces.id, doc.spaceId));
  // Coleção com o caminho completo (topo → ela), para breadcrumbs e MCP
  const trail = doc.collectionId ? await collectionTrail(c, doc.collectionId) : [];
  const col = trail.length ? { ...trail[trail.length - 1], path: trail } : null;
  const owner = doc.ownerId ? (await c.tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, doc.ownerId)))[0] ?? null : null;
  if (opts.recordView && published) {
    await c.tx.insert(documentViews).values({ tenantId: c.tenantId, documentId: id, actorType: c.subject.type, actorId: subjectId(c.subject), source: c.source ?? 'ui' });
  }
  return {
    id: doc.id, slug: doc.slug, status: doc.status, spaceId: doc.spaceId, space, collection: col, type,
    owner, defaultLanguage: doc.defaultLanguage, reviewIntervalDays: doc.reviewIntervalDays, reviewDueAt: doc.reviewDueAt,
    reviewOverdue: !!doc.reviewDueAt && doc.reviewDueAt < new Date(), archivedAt: doc.archivedAt, trashedAt: doc.trashedAt,
    createdAt: doc.createdAt, updatedAt: doc.updatedAt, templateId: doc.templateId,
    language: variant.language, languageFallback: fallback,
    variants: variants.map((v) => ({ id: v.id, language: v.language, title: v.title, publishedNumber: v.publishedNumber, published: !!v.publishedVersionId, hasDraft: !!v.draftVersionId })),
    title: published?.title ?? variant.title,
    published: published ? { id: published.id, number: published.number, title: published.title, contentJson: published.contentJson, contentMd: published.contentMd, metadata: published.metadata, publishedAt: published.publishedAt, changeNote: published.changeNote } : null,
    draft,
    level, canEdit: level >= 2 && !c.emergency, canApprove: level >= 3 && !c.emergency,
  };
}

export async function getDocumentBySlug(c: Ctx, slug: string, language?: string, opts: { recordView?: boolean } = { recordView: true }) {
  const [d] = await c.tx.select({ id: documents.id }).from(documents).where(eq(documents.slug, slug));
  if (!d) throw notFound('Documento');
  return getDocument(c, d.id, { language, recordView: opts.recordView });
}

export async function updateDocument(c: Ctx, id: string, input: { collectionId?: string | null; typeId?: string; ownerId?: string | null; reviewIntervalDays?: number | null; position?: number; spaceId?: string }) {
  await requireDocRole(c, id, 2);
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, id));
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (input.spaceId && input.spaceId !== doc.spaceId) {
    await requireSpaceRole(c, input.spaceId, 2);
    patch.spaceId = input.spaceId;
    patch.collectionId = null;
  }
  if (input.collectionId !== undefined) {
    if (input.collectionId) {
      const [col] = await c.tx.select().from(collections).where(eq(collections.id, input.collectionId));
      if (!col || col.spaceId !== (patch.spaceId ?? doc.spaceId)) throw invalid('Coleção não pertence ao Espaço');
      if ((await collectionRole(c, input.collectionId)) < 2) throw forbidden('Exige papel de editor na Coleção');
    }
    patch.collectionId = input.collectionId;
  }
  if (input.typeId) { await getDocumentType(c, input.typeId); patch.typeId = input.typeId; }
  if (input.ownerId !== undefined) patch.ownerId = input.ownerId;
  if (input.position !== undefined) patch.position = input.position;
  if (input.reviewIntervalDays !== undefined) {
    patch.reviewIntervalDays = input.reviewIntervalDays;
    const [v] = await c.tx.select({ at: documentVariants.publishedAt }).from(documentVariants).where(and(eq(documentVariants.documentId, id), eq(documentVariants.language, doc.defaultLanguage)));
    patch.reviewDueAt = input.reviewIntervalDays && v?.at ? new Date(v.at.getTime() + input.reviewIntervalDays * 864e5) : null;
  }
  await c.tx.update(documents).set(patch).where(eq(documents.id, id));
  await audit(c, 'document.updated', 'document', id, input as any);
  // mover de espaço/coleção muda a visibilidade: reindexa para refletir metadados
  if (patch.spaceId || patch.collectionId !== undefined || patch.typeId) await enqueue('index_version', { tenantId: c.tenantId, documentId: id });
  return getDocument(c, id);
}

/** Confirma a Revisão Periódica sem alterar conteúdo: renova a data */
export async function confirmReview(c: Ctx, id: string) {
  await requireDocRole(c, id, 2);
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, id));
  if (!doc.reviewIntervalDays) throw invalid('Documento sem Revisão Periódica');
  const due = new Date(Date.now() + doc.reviewIntervalDays * 864e5);
  await c.tx.update(documents).set({ reviewDueAt: due }).where(eq(documents.id, id));
  await audit(c, 'document.review_confirmed', 'document', id, { nextDue: due.toISOString() });
  return { reviewDueAt: due };
}

export async function archiveDocument(c: Ctx, id: string, archived: boolean) {
  await requireDocRole(c, id, 2);
  await c.tx.update(documents).set({ status: archived ? 'archived' : 'active', archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(documents.id, id));
  await audit(c, archived ? 'document.archived' : 'document.unarchived', 'document', id);
  await enqueue(archived ? 'unindex_document' : 'index_version', { tenantId: c.tenantId, documentId: id });
}

export async function trashDocument(c: Ctx, id: string) {
  await requireDocRole(c, id, 2);
  await c.tx.update(documents).set({ status: 'trashed', trashedAt: new Date(), updatedAt: new Date() }).where(eq(documents.id, id));
  await audit(c, 'document.trashed', 'document', id);
  await enqueue('unindex_document', { tenantId: c.tenantId, documentId: id });
}

export async function restoreDocument(c: Ctx, id: string) {
  await requireDocRole(c, id, 2);
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, id));
  if (doc.status !== 'trashed') throw invalid('Documento não está na Lixeira');
  await c.tx.update(documents).set({ status: 'active', trashedAt: null, updatedAt: new Date() }).where(eq(documents.id, id));
  await audit(c, 'document.restored', 'document', id);
  await enqueue('index_version', { tenantId: c.tenantId, documentId: id });
}

/** Exclusão definitiva a partir da Lixeira (Admin) */
export async function deleteForever(c: Ctx, id: string) {
  requireAdmin(c);
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, id));
  if (!doc) throw notFound('Documento');
  if (doc.status !== 'trashed') throw invalid('Mova para a Lixeira antes');
  await audit(c, 'document.deleted_forever', 'document', id);
  await enqueue('purge_trash', { tenantId: c.tenantId, documentIds: [id] });
}

export async function listTrash(c: Ctx) {
  return (await c.tx.execute(sql`select d.id, d.slug, d.trashed_at as "trashedAt", v.title, s.name as "spaceName",
      d.trashed_at + interval '30 days' as "purgeAt"
    from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language
    join spaces s on s.id = d.space_id
    where d.status = 'trashed' and document_role(d.id) >= 2 order by d.trashed_at desc`)).rows;
}

export interface ListFilters {
  spaceIds?: string[]; collectionId?: string; /** inclui subcoleções (padrão: true) */ recursive?: boolean; typeKeys?: string[]; tags?: string[]; ownerId?: string; status?: 'active' | 'archived';
  reviewOverdue?: boolean; publishedOnly?: boolean; language?: string; audience?: string; criticality?: string; limit?: number; offset?: number; q?: string;
}

/** Lista documentos visíveis (com metadados da versão publicada) — UI e MCP list_documents */
export async function listDocuments(c: Ctx, f: ListFilters = {}) {
  const lang = f.language ?? null;
  const conds = [sql`d.status = ${f.status ?? 'active'}`];
  if (f.spaceIds?.length) conds.push(sql`d.space_id = any(${`{${f.spaceIds.join(',')}}`}::uuid[])`);
  if (f.collectionId) {
    conds.push(f.recursive === false ? sql`d.collection_id = ${f.collectionId}`
      : sql`d.collection_id in (select collection_subtree(${f.collectionId}::uuid))`);
  }
  if (f.typeKeys?.length) conds.push(sql`t.key = any(${`{${f.typeKeys.join(',')}}`}::text[])`);
  if (f.ownerId) conds.push(sql`d.owner_id = ${f.ownerId}`);
  if (f.reviewOverdue) conds.push(sql`d.review_due_at < now()`);
  if (f.tags?.length) conds.push(sql`coalesce(pv.metadata->'tags','[]'::jsonb) ?| ${`{${f.tags.join(',')}}`}::text[]`);
  if (f.audience) conds.push(sql`pv.metadata->>'audience' = ${f.audience}`);
  if (f.criticality) conds.push(sql`pv.metadata->>'criticality' = ${f.criticality}`);
  if (f.q) conds.push(sql`coalesce(pv.title, vd.title) ilike ${'%' + f.q + '%'}`);
  if (f.publishedOnly || c.subject.type !== 'user') conds.push(sql`pv.id is not null`);
  else conds.push(sql`(pv.id is not null or document_role(d.id) >= 2)`);
  const where = sql.join(conds, sql` and `);
  const r = await c.tx.execute(sql`
    select d.id, d.slug, d.space_id as "spaceId", s.name as "spaceName", d.collection_id as "collectionId",
      case when d.collection_id is null then '{}'::text[] else collection_path(d.collection_id) end as "collectionPath",
      coalesce(pv.title, vd.title) as title, t.key as "typeKey", t.name as "typeName", v.language,
      pv.number as version, pv.published_at as "publishedAt", pv.metadata, d.owner_id as "ownerId", u.name as "ownerName",
      d.review_due_at as "reviewDueAt", (d.review_due_at < now()) as "reviewOverdue", d.updated_at as "updatedAt",
      (v.draft_version_id is not null and document_role(d.id) >= 2) as "hasDraft"
    from documents d
    join document_variants vd on vd.document_id = d.id and vd.language = d.default_language
    join document_variants v on v.id = coalesce((select x.id from document_variants x where x.document_id = d.id and x.language = ${lang} and x.published_version_id is not null), vd.id)
    left join versions pv on pv.id = v.published_version_id
    join document_types t on t.id = d.type_id
    join spaces s on s.id = d.space_id
    left join users u on u.id = d.owner_id
    where ${where}
    order by d.updated_at desc limit ${f.limit ?? 100} offset ${f.offset ?? 0}`);
  return r.rows.map((x: any) => ({ ...x, reviewOverdue: !!x.reviewOverdue }));
}

/** Documentos que referenciam este (somente os que o sujeito pode ver — RLS em doc_links) */
export async function backlinks(c: Ctx, id: string) {
  await requireDocRole(c, id, 1);
  return (await c.tx.execute(sql`
    select d.id, d.slug, v.title, s.name as "spaceName" from doc_links l
    join documents d on d.id = l.source_document_id and d.status = 'active'
    join document_variants v on v.document_id = d.id and v.language = d.default_language and v.published_version_id is not null
    join spaces s on s.id = d.space_id
    where l.target_document_id = ${id} order by v.title`)).rows;
}

/** Resolve rótulos de links: alvo invisível ⇒ "documento restrito" (não vaza título) */
export async function resolveDocLinks(c: Ctx, ids: string[]) {
  if (!ids.length) return {};
  const rows = (await c.tx.execute(sql`select d.id, d.slug, coalesce(v.title, '') as title, (v.published_version_id is not null) as published
    from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language
    where d.id = any(${`{${ids.join(',')}}`}::uuid[]) and d.status = 'active'`)).rows as any[];
  const out: Record<string, { restricted: boolean; title?: string; slug?: string }> = {};
  for (const id of ids) {
    const r = rows.find((x) => x.id === id);
    out[id] = r && (r.published || c.subject.type === 'user') ? { restricted: false, title: r.title, slug: r.slug } : { restricted: true };
  }
  return out;
}

/** Busca rápida por título (autocomplete de @/[[ no editor) */
export async function quickFind(c: Ctx, q: string, limit = 10) {
  return (await c.tx.execute(sql`select d.id, d.slug, v.title, s.name as "spaceName" from documents d
    join document_variants v on v.document_id = d.id and v.language = d.default_language
    join spaces s on s.id = d.space_id
    where d.status = 'active' and unaccent(v.title) ilike unaccent(${'%' + q + '%'}) order by v.title limit ${limit}`)).rows;
}

// ───────── Traduções (D25) ─────────
export async function addTranslation(c: Ctx, documentId: string, language: string, opts: { aiAssist?: boolean } = {}) {
  await requireDocRole(c, documentId, 2);
  if (!LANGUAGES.some((l) => l.code === language)) throw invalid('Idioma não suportado');
  const { doc, variants } = await variantFor(c, documentId);
  if (variants.some((v) => v.language === language)) throw conflict('Tradução já existe');
  const base = variants.find((v) => v.language === doc.defaultLanguage)!;
  const basePub = base.publishedVersionId ? (await c.tx.select().from(versions).where(eq(versions.id, base.publishedVersionId)))[0] : null;
  const variantId = randomUUID(), versionId = randomUUID();
  const uid = actingUserId(c);
  const title = basePub?.title ?? base.title;
  await c.tx.insert(documentVariants).values({ id: variantId, tenantId: c.tenantId, documentId, language, title, draftVersionId: versionId });
  const content = emptyDoc();
  await c.tx.insert(versions).values({ id: versionId, tenantId: c.tenantId, documentId, variantId, language, title, contentJson: content, contentMd: '', metadata: basePub?.metadata ?? {}, authorId: uid, editorIds: uid ? [uid] : [] });
  await audit(c, 'translation.created', 'document', documentId, { language, aiAssist: !!opts.aiAssist });
  if (opts.aiAssist && basePub) await enqueue('translate', { tenantId: c.tenantId, versionId, from: doc.defaultLanguage, to: language, sourceVersionId: basePub.id });
  return { variantId, versionId, language };
}

export async function deleteTranslation(c: Ctx, documentId: string, language: string) {
  await requireDocRole(c, documentId, 2);
  const { doc, variants } = await variantFor(c, documentId);
  if (language === doc.defaultLanguage) throw invalid('Não é possível remover o idioma padrão');
  const v = variants.find((x) => x.language === language);
  if (!v) throw notFound('Tradução');
  await c.tx.delete(documentVariants).where(eq(documentVariants.id, v.id));
  await audit(c, 'translation.deleted', 'document', documentId, { language });
  await enqueue('index_version', { tenantId: c.tenantId, documentId });
}
export { inArray, desc, documentRole, requireWritable };
