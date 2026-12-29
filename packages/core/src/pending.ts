/** Pendências (substitui notificações na v1 — D3) */
import { versions, documents, documentVariants, comments, commentMentions, users, accessRequests, decisions } from '@docbase/db';
import { sql } from 'drizzle-orm';
import type { Ctx } from './context.js';
import { userId, isAdmin } from './context.js';
import { eligibility } from './versions.js';
import { documentRole } from './access.js';

export async function myPending(c: Ctx) {
  const uid = userId(c);
  // 1) Revisões aguardando minha decisão
  const inReview = (await c.tx.execute(sql`
    select v.id, v.document_id as "documentId", v.language, v.title, v.change_note as "changeNote", v.submitted_at as "submittedAt",
      v.ai_proposed as "aiProposed", v.current_step as "currentStep", v.policy_snapshot as "policySnapshot", d.slug, s.name as "spaceName",
      u.name as "submittedByName"
    from versions v join documents d on d.id = v.document_id join spaces s on s.id = d.space_id left join users u on u.id = v.submitted_by
    where v.state = 'in_review' and d.status = 'active' order by v.submitted_at`)).rows as any[];
  const reviews = [];
  for (const r of inReview) {
    const [full] = await c.tx.select().from(versions).where(sql`id = ${r.id}`);
    const level = await documentRole(c, r.documentId);
    if ((await eligibility(c, full, level)).eligible) {
      reviews.push({ ...r, stepName: r.policySnapshot?.[r.currentStep]?.name, policySnapshot: undefined, waitingDays: Math.floor((Date.now() - new Date(r.submittedAt).getTime()) / 864e5) });
    }
  }
  // 2) Meus documentos com Revisão Periódica vencida
  const overdue = (await c.tx.execute(sql`
    select d.id, d.slug, v.title, d.review_due_at as "reviewDueAt", s.name as "spaceName"
    from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language
    join spaces s on s.id = d.space_id
    where d.owner_id = ${uid} and d.status = 'active' and d.review_due_at < now() order by d.review_due_at`)).rows;
  // 3) Sugestões abertas em documentos que sou dono
  const suggestions = (await c.tx.execute(sql`
    select cm.id, cm.document_id as "documentId", d.slug, v.title, cm.body, cm.created_at as "createdAt", u.name as "authorName"
    from comments cm join documents d on d.id = cm.document_id
    join document_variants v on v.document_id = d.id and v.language = d.default_language
    join users u on u.id = cm.author_id
    where cm.kind = 'suggestion' and cm.parent_id is null and cm.resolved_at is null and d.owner_id = ${uid} order by cm.created_at desc`)).rows;
  // 4) Menções não vistas
  const mentions = (await c.tx.execute(sql`
    select cm.id, cm.document_id as "documentId", d.slug, v.title, cm.body, cm.kind, cm.created_at as "createdAt", u.name as "authorName"
    from comment_mentions m join comments cm on cm.id = m.comment_id join documents d on d.id = cm.document_id
    join document_variants v on v.document_id = d.id and v.language = d.default_language
    join users u on u.id = cm.author_id
    where m.user_id = ${uid} and m.seen_at is null order by cm.created_at desc`)).rows;
  // 5) Meus rascunhos (inclui rejeitados)
  const drafts = (await c.tx.execute(sql`
    select v.id, v.document_id as "documentId", d.slug, v.title, v.state, v.language, v.updated_at as "updatedAt",
      (select dc.comment from decisions dc where dc.version_id = v.id and dc.decision = 'reject' and dc.round = v.review_round order by dc.created_at desc limit 1) as "rejectionComment"
    from versions v join documents d on d.id = v.document_id
    where v.state in ('draft','in_review') and ${uid} = any(v.editor_ids) and d.status = 'active' order by v.updated_at desc limit 50`)).rows;
  // 6) Pedidos de acesso (Admins)
  const accessReqs = isAdmin(c) ? (await c.tx.execute(sql`
    select r.id, r.space_id as "spaceId", s.name as "spaceName", u.name as "userName", u.email as "userEmail", r.message, r.created_at as "createdAt"
    from access_requests r join spaces s on s.id = r.space_id join users u on u.id = r.user_id where r.status = 'pending' order by r.created_at`)).rows : [];
  return {
    reviews, overdue, suggestions, mentions, drafts, accessRequests: accessReqs,
    counts: { reviews: reviews.length, overdue: overdue.length, suggestions: suggestions.length, mentions: mentions.length, accessRequests: accessReqs.length },
  };
}
export { documents, documentVariants, comments, commentMentions, users, accessRequests, decisions };
