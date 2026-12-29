/** Comentários inline/gerais (revisão) e Sugestões de leitores (D19) */
import { randomUUID } from 'node:crypto';
import { comments, commentMentions, users, memberships, documentVariants } from '@docbase/db';
import { and, eq, isNull, desc, asc, inArray } from 'drizzle-orm';
import { notFound, invalid, forbidden } from '@docbase/shared';
import type { Ctx } from './context.js';
import { userId, requireWritable, isAdmin } from './context.js';
import { audit } from './audit.js';
import { requireDocRole } from './access.js';
import { variantFor } from './documents.js';

/** Menções no formato @[Nome](user:ID) */
const MENTION = /@\[[^\]]+\]\(user:([^)]+)\)/g;

export async function listComments(c: Ctx, documentId: string, opts: { language?: string; includeResolved?: boolean } = {}) {
  await requireDocRole(c, documentId, 1);
  const { variant } = await variantFor(c, documentId, opts.language);
  // RLS: comentários de rascunho só para editores; sugestões para editores ou o próprio autor
  return c.tx.select({
    id: comments.id, kind: comments.kind, anchor: comments.anchor, body: comments.body, parentId: comments.parentId,
    versionId: comments.versionId, resolvedAt: comments.resolvedAt, createdAt: comments.createdAt,
    authorId: comments.authorId, authorName: users.name,
  }).from(comments).innerJoin(users, eq(users.id, comments.authorId))
    .where(and(eq(comments.documentId, documentId), eq(comments.variantId, variant.id), opts.includeResolved ? undefined : isNull(comments.resolvedAt)))
    .orderBy(asc(comments.createdAt));
}

export async function addComment(c: Ctx, documentId: string, input: { kind: 'inline' | 'general' | 'suggestion'; body: string; anchor?: { quote: string; from?: number; to?: number } | null; parentId?: string; language?: string }) {
  requireWritable(c);
  const uid = userId(c);
  const level = await requireDocRole(c, documentId, 1);
  if (input.kind !== 'suggestion' && level < 2) throw forbidden('Leitores podem apenas enviar Sugestões');
  if (input.kind === 'inline' && !input.anchor?.quote) throw invalid('Comentário inline precisa de trecho');
  const { variant } = await variantFor(c, documentId, input.language);
  let kind = input.kind;
  if (input.parentId) {
    const [p] = await c.tx.select().from(comments).where(eq(comments.id, input.parentId));
    if (!p || p.documentId !== documentId) throw notFound('Comentário');
    kind = p.kind; // respostas herdam o tipo da thread
  }
  const versionId = kind === 'suggestion' ? variant.publishedVersionId : variant.draftVersionId ?? variant.publishedVersionId;
  const id = randomUUID();
  await c.tx.insert(comments).values({ id, tenantId: c.tenantId, documentId, variantId: variant.id, versionId, kind, anchor: input.anchor ?? null, body: input.body, authorId: uid, parentId: input.parentId ?? null });
  const mentioned = [...new Set([...input.body.matchAll(MENTION)].map((m) => m[1]))].filter((m) => m !== uid);
  if (mentioned.length) {
    const valid = await c.tx.select({ u: memberships.userId }).from(memberships).where(inArray(memberships.userId, mentioned));
    if (valid.length) await c.tx.insert(commentMentions).values(valid.map((v) => ({ tenantId: c.tenantId, commentId: id, documentId, userId: v.u })));
  }
  await audit(c, kind === 'suggestion' ? 'suggestion.created' : 'comment.created', 'document', documentId, { commentId: id, kind });
  return { id, kind };
}

export async function resolveComment(c: Ctx, documentId: string, commentId: string, resolved: boolean) {
  requireWritable(c);
  const uid = userId(c);
  const level = await requireDocRole(c, documentId, 1);
  const [cm] = await c.tx.select().from(comments).where(eq(comments.id, commentId));
  if (!cm || cm.documentId !== documentId) throw notFound('Comentário');
  if (level < 2 && cm.authorId !== uid) throw forbidden();
  await c.tx.update(comments).set({ resolvedAt: resolved ? new Date() : null, resolvedBy: resolved ? uid : null }).where(eq(comments.id, cm.parentId ?? cm.id));
  await audit(c, resolved ? 'comment.resolved' : 'comment.reopened', 'document', documentId, { commentId });
}

export async function deleteComment(c: Ctx, documentId: string, commentId: string) {
  requireWritable(c);
  const uid = userId(c);
  const [cm] = await c.tx.select().from(comments).where(eq(comments.id, commentId));
  if (!cm || cm.documentId !== documentId) throw notFound('Comentário');
  if (cm.authorId !== uid && !isAdmin(c)) throw forbidden('Só o autor ou um Admin');
  await c.tx.delete(comments).where(eq(comments.id, commentId));
  await c.tx.delete(comments).where(eq(comments.parentId, commentId));
  await audit(c, 'comment.deleted', 'document', documentId, { commentId });
}

export async function markMentionsSeen(c: Ctx, commentIds: string[]) {
  const uid = userId(c);
  if (!commentIds.length) return;
  await c.tx.update(commentMentions).set({ seenAt: new Date() }).where(and(eq(commentMentions.userId, uid), inArray(commentMentions.commentId, commentIds)));
}
export { desc, documentVariants };
