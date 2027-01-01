/**
 * Ciclo de vida: Rascunho único → Revisão (etapas) → Publicação → Histórico.
 * Invariantes: um Rascunho ativo por variante; versões publicadas imutáveis;
 * o autor/editores não decidem a própria Revisão (exceto o Owner da Empresa); a IA só vê publicado.
 */
import { randomUUID } from 'node:crypto';
import { documents, documentVariants, versions, decisions, users, groupMembers, docLinks, templates, type ApprovalStep, type DocMetadata } from '@docbase/db';
import { and, eq, sql, desc, inArray, or } from 'drizzle-orm';
import { diffLines } from 'diff';
import type { PMNode } from '@docbase/shared/editor';
import { toMarkdown, extractDocLinks, imagesMissingAlt } from '@docbase/shared/markdown';
import { notFound, invalid, conflict, forbidden } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireWritable, actingUserId } from './context.js';
import { audit } from './audit.js';
import { requireDocRole, documentRole } from './access.js';
import { validateMetadata } from './types.js';
import { variantFor } from './documents.js';
import { effectivePolicy } from './spaces.js';
import { enqueue } from './queue.js';

async function loadVersion(c: Ctx, id: string) {
  const [v] = await c.tx.select().from(versions).where(eq(versions.id, id));
  if (!v) throw notFound('Versão');
  return v;
}

/** Rascunho ativo (criando a partir da versão publicada se não houver) */
export async function startDraft(c: Ctx, documentId: string, language?: string) {
  await requireDocRole(c, documentId, 2);
  const { doc, variant } = await variantFor(c, documentId, language);
  if (doc.status !== 'active') throw invalid('Documento arquivado ou na Lixeira');
  if (variant.draftVersionId) return loadVersion(c, variant.draftVersionId);
  const pub = variant.publishedVersionId ? await loadVersion(c, variant.publishedVersionId) : null;
  if (!pub) throw invalid('Variante sem versão publicada nem rascunho');
  const id = randomUUID();
  const uid = actingUserId(c);
  await c.tx.insert(versions).values({
    id, tenantId: c.tenantId, documentId, variantId: variant.id, language: variant.language, title: pub.title,
    contentJson: pub.contentJson, contentMd: pub.contentMd, metadata: pub.metadata, authorId: uid, editorIds: uid ? [uid] : [], baseVersionId: pub.id,
  });
  // corrida: dois editores iniciando ao mesmo tempo → só um rascunho fica
  const upd = await c.tx.execute(sql`update document_variants set draft_version_id = ${id} where id = ${variant.id} and draft_version_id is null`);
  if (!upd.rowCount) {
    await c.tx.delete(versions).where(eq(versions.id, id));
    const [again] = await c.tx.select().from(documentVariants).where(eq(documentVariants.id, variant.id));
    return loadVersion(c, again.draftVersionId!);
  }
  await audit(c, 'draft.started', 'document', documentId, { language: variant.language, versionId: id });
  return loadVersion(c, id);
}

export async function getDraft(c: Ctx, documentId: string, language?: string) {
  await requireDocRole(c, documentId, 2);
  const { variant } = await variantFor(c, documentId, language);
  if (!variant.draftVersionId) return null;
  const v = await loadVersion(c, variant.draftVersionId);
  return { ...v, ydoc: undefined };
}

export async function saveDraft(c: Ctx, documentId: string, language: string | undefined, input: { title?: string; contentJson?: PMNode; metadata?: DocMetadata }) {
  await requireDocRole(c, documentId, 2);
  const { doc, variant } = await variantFor(c, documentId, language);
  if (!variant.draftVersionId) throw notFound('Rascunho');
  const v = await loadVersion(c, variant.draftVersionId);
  if (v.state !== 'draft') throw conflict('Rascunho em revisão não pode ser editado — retire da revisão primeiro');
  if (input.metadata) await validateMetadata(c, doc.typeId, input.metadata, false);
  const uid = actingUserId(c);
  const editorIds = uid && !v.editorIds.includes(uid) ? [...v.editorIds, uid] : v.editorIds;
  await c.tx.update(versions).set({
    ...(input.title ? { title: input.title } : {}),
    ...(input.contentJson ? { contentJson: input.contentJson, contentMd: toMarkdown(input.contentJson) } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
    editorIds, updatedAt: new Date(),
  }).where(eq(versions.id, v.id));
  if (input.title && !variant.publishedVersionId) await c.tx.update(documentVariants).set({ title: input.title }).where(eq(documentVariants.id, variant.id));
  return { ...(await loadVersion(c, v.id)), ydoc: undefined };
}

export async function discardDraft(c: Ctx, documentId: string, language?: string) {
  await requireDocRole(c, documentId, 2);
  const { variant } = await variantFor(c, documentId, language);
  if (!variant.draftVersionId) throw notFound('Rascunho');
  if (!variant.publishedVersionId) throw invalid('Documento nunca publicado: mova-o para a Lixeira');
  const v = await loadVersion(c, variant.draftVersionId);
  if (v.state === 'in_review') throw conflict('Retire da revisão antes de descartar');
  await c.tx.update(documentVariants).set({ draftVersionId: null }).where(eq(documentVariants.id, variant.id));
  await c.tx.delete(versions).where(eq(versions.id, v.id));
  await audit(c, 'draft.discarded', 'document', documentId, { language: variant.language });
}

// ───────── revisão ─────────
export async function submitForReview(c: Ctx, documentId: string, language: string | undefined, changeNote: string) {
  await requireDocRole(c, documentId, 2);
  const { doc, variant } = await variantFor(c, documentId, language);
  if (!variant.draftVersionId) throw notFound('Rascunho');
  const v = await loadVersion(c, variant.draftVersionId);
  if (v.state !== 'draft') throw conflict('Já está em revisão');
  if (!changeNote?.trim() || changeNote.trim().length < 3) throw invalid('Nota de Alteração é obrigatória');
  const extraRequired = doc.templateId ? ((await c.tx.select({ r: templates.requiredFields }).from(templates).where(eq(templates.id, doc.templateId)))[0]?.r ?? []) : [];
  await validateMetadata(c, doc.typeId, v.metadata, true, extraRequired);
  const missingAlt = imagesMissingAlt(v.contentJson as PMNode);
  if (missingAlt.length) throw invalid('Todas as imagens precisam de texto alternativo (alt text)', { images: missingAlt });
  if (!(v.contentMd ?? '').trim()) throw invalid('O documento está vazio');
  const policy = await effectivePolicy(c, doc.spaceId, doc.collectionId);
  const uid = actingUserId(c);
  await c.tx.update(versions).set({
    state: 'in_review', changeNote: changeNote.trim(), policySnapshot: policy, currentStep: 0, reviewRound: v.reviewRound + 1,
    submittedAt: new Date(), submittedBy: uid, updatedAt: new Date(),
  }).where(eq(versions.id, v.id));
  await audit(c, 'review.submitted', 'document', documentId, { versionId: v.id, language: variant.language, changeNote, steps: policy.length });
  return reviewStatus(c, documentId, variant.language);
}

export async function withdrawReview(c: Ctx, documentId: string, language?: string) {
  await requireDocRole(c, documentId, 2);
  const { variant } = await variantFor(c, documentId, language);
  const v = variant.draftVersionId ? await loadVersion(c, variant.draftVersionId) : null;
  if (!v || v.state !== 'in_review') throw invalid('Não está em revisão');
  await c.tx.update(versions).set({ state: 'draft', currentStep: 0, updatedAt: new Date() }).where(eq(versions.id, v.id));
  await audit(c, 'review.withdrawn', 'document', documentId, { versionId: v.id });
}

async function userGroups(c: Ctx, uid: string) {
  return (await c.tx.select({ g: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, uid))).map((r) => r.g);
}

/** O usuário pode decidir a etapa atual? (e por quê não) */
export async function eligibility(c: Ctx, v: typeof versions.$inferSelect, level: number): Promise<{ eligible: boolean; reason?: string }> {
  if (c.subject.type !== 'user') return { eligible: false, reason: 'Apenas usuários decidem revisões' };
  if (c.emergency) return { eligible: false, reason: 'Acesso Emergencial é somente leitura' };
  const uid = c.subject.userId;
  if (v.state !== 'in_review' || !v.policySnapshot) return { eligible: false, reason: 'Não está em revisão' };
  // Sem autoaprovação, exceto para o Owner da Empresa (ex.: Empresa de um único membro)
  const isOwnChange = v.authorId === uid || v.submittedBy === uid || v.editorIds.includes(uid);
  if (isOwnChange && c.tenantRole !== 'owner') return { eligible: false, reason: 'Autores e editores não aprovam a própria alteração' };
  const step = v.policySnapshot[v.currentStep];
  if (!step) return { eligible: false, reason: 'Etapa inválida' };
  if (step.userIds.length || step.groupIds.length) {
    const gs = await userGroups(c, uid);
    if (!step.userIds.includes(uid) && !step.groupIds.some((g) => gs.includes(g))) return { eligible: false, reason: `Você não é aprovador da etapa "${step.name}"` };
    if (level < 2) return { eligible: false, reason: 'Sem acesso ao rascunho' };
  } else if (level < 3) return { eligible: false, reason: 'Exige papel de aprovador no Espaço' };
  const [already] = await c.tx.select().from(decisions).where(and(eq(decisions.versionId, v.id), eq(decisions.step, v.currentStep), eq(decisions.round, v.reviewRound), eq(decisions.userId, uid)));
  if (already) return { eligible: false, reason: 'Você já decidiu esta etapa' };
  return { eligible: true };
}

export async function reviewStatus(c: Ctx, documentId: string, language?: string) {
  const level = await requireDocRole(c, documentId, 2);
  const { variant } = await variantFor(c, documentId, language);
  const v = variant.draftVersionId ? await loadVersion(c, variant.draftVersionId) : null;
  if (!v) return { state: 'none' as const };
  const ds = await c.tx.select({ id: decisions.id, step: decisions.step, round: decisions.round, decision: decisions.decision, comment: decisions.comment, createdAt: decisions.createdAt, userId: decisions.userId, userName: users.name })
    .from(decisions).innerJoin(users, eq(users.id, decisions.userId)).where(eq(decisions.versionId, v.id)).orderBy(desc(decisions.createdAt));
  const el = await eligibility(c, v, level);
  return {
    state: v.state, versionId: v.id, changeNote: v.changeNote, submittedAt: v.submittedAt, submittedBy: v.submittedBy, aiProposed: v.aiProposed,
    steps: (v.policySnapshot ?? []).map((s, i) => ({
      ...s, index: i,
      approvals: ds.filter((d) => d.step === i && d.round === v.reviewRound && d.decision === 'approve').length,
      status: v.state !== 'in_review' ? 'pending' : i < v.currentStep ? 'approved' : i === v.currentStep ? 'current' : 'pending',
    })),
    currentStep: v.currentStep, round: v.reviewRound, decisions: ds, canDecide: el.eligible, cannotDecideReason: el.reason,
  };
}

export async function decide(c: Ctx, documentId: string, language: string | undefined, decision: 'approve' | 'reject', comment?: string) {
  requireWritable(c);
  const level = await requireDocRole(c, documentId, 1);
  const { variant } = await variantFor(c, documentId, language);
  const v = variant.draftVersionId ? await loadVersion(c, variant.draftVersionId) : null;
  if (!v || v.state !== 'in_review') throw invalid('Não há revisão pendente');
  const el = await eligibility(c, v, level);
  if (!el.eligible) throw forbidden(el.reason);
  if (decision === 'reject' && !comment?.trim()) throw invalid('Rejeição exige comentário');
  const uid = (c.subject as { userId: string }).userId;
  await c.tx.insert(decisions).values({ id: randomUUID(), tenantId: c.tenantId, versionId: v.id, documentId, step: v.currentStep, round: v.reviewRound, userId: uid, decision, comment: comment ?? null });
  if (decision === 'reject') {
    await c.tx.update(versions).set({ state: 'draft', currentStep: 0, updatedAt: new Date() }).where(eq(versions.id, v.id));
    await audit(c, 'review.rejected', 'document', documentId, { versionId: v.id, step: v.currentStep, comment });
    return { outcome: 'rejected' as const };
  }
  await audit(c, 'review.approved_step', 'document', documentId, { versionId: v.id, step: v.currentStep });
  const step = v.policySnapshot![v.currentStep];
  const [{ n }] = (await c.tx.execute<{ n: number }>(sql`select count(*)::int as n from decisions where version_id = ${v.id} and step = ${v.currentStep} and round = ${v.reviewRound} and decision = 'approve'`)).rows;
  if (n < step.minApprovals) return { outcome: 'waiting' as const, approvals: n, required: step.minApprovals };
  if (v.currentStep + 1 < v.policySnapshot!.length) {
    await c.tx.update(versions).set({ currentStep: v.currentStep + 1, updatedAt: new Date() }).where(eq(versions.id, v.id));
    return { outcome: 'next_step' as const, step: v.currentStep + 1 };
  }
  const published = await publish(c, v.id);
  return { outcome: 'published' as const, number: published.number };
}

/** Publica a versão: anterior vira superseded; atualiza links, Revisão Periódica e índice. */
async function publish(c: Ctx, versionId: string) {
  const v = await loadVersion(c, versionId);
  const [variant] = await c.tx.select().from(documentVariants).where(eq(documentVariants.id, v.variantId));
  const [doc] = await c.tx.select().from(documents).where(eq(documents.id, v.documentId));
  const number = variant.publishedNumber + 1;
  const now = new Date();
  if (variant.publishedVersionId) await c.tx.update(versions).set({ state: 'superseded' }).where(eq(versions.id, variant.publishedVersionId));
  await c.tx.update(versions).set({ state: 'published', number, publishedAt: now, ydoc: null, updatedAt: now }).where(eq(versions.id, v.id));
  await c.tx.update(documentVariants).set({ publishedVersionId: v.id, publishedNumber: number, publishedAt: now, draftVersionId: null, title: v.title }).where(eq(documentVariants.id, variant.id));
  const docPatch: Record<string, unknown> = { updatedAt: now };
  if (variant.language === doc.defaultLanguage && doc.reviewIntervalDays) docPatch.reviewDueAt = new Date(now.getTime() + doc.reviewIntervalDays * 864e5);
  await c.tx.update(documents).set(docPatch).where(eq(documents.id, doc.id));
  await refreshLinks(c, doc.id);
  await audit(c, 'document.published', 'document', doc.id, { versionId: v.id, number, language: variant.language, changeNote: v.changeNote });
  await enqueue('index_version', { tenantId: c.tenantId, documentId: doc.id });
  return { number };
}

/** Backlinks a partir de todas as variantes publicadas */
async function refreshLinks(c: Ctx, documentId: string) {
  const pubs = await c.tx.execute<{ content_json: PMNode }>(sql`select v.content_json from versions v join document_variants dv on dv.published_version_id = v.id where dv.document_id = ${documentId}`);
  const targets = [...new Set(pubs.rows.flatMap((r) => extractDocLinks(r.content_json)))].filter((t) => t !== documentId);
  await c.tx.execute(sql`delete from doc_links where source_document_id = ${documentId}`);
  if (targets.length) {
    await c.tx.execute(sql`insert into doc_links (tenant_id, source_document_id, target_document_id)
      select ${c.tenantId}, ${documentId}, d.id from documents d where d.id = any(${`{${targets.join(',')}}`}::uuid[]) on conflict do nothing`);
  }
}

// ───────── histórico, diff e restauração ─────────
export async function history(c: Ctx, documentId: string, language?: string) {
  const level = await requireDocRole(c, documentId, 1);
  const { variant } = await variantFor(c, documentId, language);
  const rows = await c.tx.select({
    id: versions.id, number: versions.number, state: versions.state, title: versions.title, changeNote: versions.changeNote,
    publishedAt: versions.publishedAt, submittedAt: versions.submittedAt, createdAt: versions.createdAt, updatedAt: versions.updatedAt,
    authorId: versions.authorId, authorName: users.name, aiProposed: versions.aiProposed,
  }).from(versions).leftJoin(users, eq(users.id, versions.authorId))
    .where(and(eq(versions.variantId, variant.id), level >= 2 ? undefined : inArray(versions.state, ['published', 'superseded'])))
    .orderBy(desc(versions.createdAt));
  return rows;
}

export async function getVersion(c: Ctx, documentId: string, versionId: string) {
  await requireDocRole(c, documentId, 1);
  const v = await loadVersion(c, versionId); // RLS: leitores só enxergam publicadas/superseded
  if (v.documentId !== documentId) throw notFound('Versão');
  return { ...v, ydoc: undefined };
}

export async function diffVersions(c: Ctx, documentId: string, fromId: string, toId: string) {
  const a = await getVersion(c, documentId, fromId);
  const b = await getVersion(c, documentId, toId);
  const parts = diffLines(a.contentMd ?? '', b.contentMd ?? '');
  return {
    from: { id: a.id, number: a.number, state: a.state, title: a.title },
    to: { id: b.id, number: b.number, state: b.state, title: b.title },
    titleChanged: a.title !== b.title,
    metadataChanged: JSON.stringify(a.metadata) !== JSON.stringify(b.metadata),
    metadata: { from: a.metadata, to: b.metadata },
    hunks: parts.map((p) => ({ type: p.added ? 'added' : p.removed ? 'removed' : 'same', value: p.value })),
  };
}

/** Restaurar Versão: cria (ou sobrescreve) o Rascunho com o conteúdo antigo. Nunca reescreve o histórico. */
export async function restoreVersion(c: Ctx, documentId: string, versionId: string) {
  await requireDocRole(c, documentId, 2);
  const old = await getVersion(c, documentId, versionId);
  if (!['published', 'superseded'].includes(old.state)) throw invalid('Só versões publicadas podem ser restauradas');
  const { variant } = await variantFor(c, documentId, old.language);
  const uid = actingUserId(c);
  if (variant.draftVersionId) {
    const d = await loadVersion(c, variant.draftVersionId);
    if (d.state === 'in_review') throw conflict('Há uma revisão em andamento');
    await c.tx.update(versions).set({ title: old.title, contentJson: old.contentJson, contentMd: old.contentMd, metadata: old.metadata, baseVersionId: old.id, ydoc: null, editorIds: uid && !d.editorIds.includes(uid) ? [...d.editorIds, uid] : d.editorIds, updatedAt: new Date() }).where(eq(versions.id, d.id));
  } else {
    const id = randomUUID();
    await c.tx.insert(versions).values({ id, tenantId: c.tenantId, documentId, variantId: variant.id, language: variant.language, title: old.title, contentJson: old.contentJson, contentMd: old.contentMd, metadata: old.metadata, authorId: uid, editorIds: uid ? [uid] : [], baseVersionId: old.id });
    await c.tx.update(documentVariants).set({ draftVersionId: id }).where(eq(documentVariants.id, variant.id));
  }
  await audit(c, 'version.restored', 'document', documentId, { fromVersionId: old.id, number: old.number });
  return getDraft(c, documentId, variant.language);
}
export { or, documentRole };
export type { ApprovalStep };
