/** Analytics para Admins (D36) e consulta/exportação da Auditoria (D34) */
import { auditEvents, sql } from '@docbase/db';
import { and, desc, eq, gte, lte, lt, like } from 'drizzle-orm';
import type { Ctx } from './context.js';
import { requireAdmin } from './context.js';

export async function analytics(c: Ctx, days = 30) {
  requireAdmin(c);
  const since = sql`now() - make_interval(days => ${days})`;
  const topDocs = (await c.tx.execute(sql`
    select d.id, d.slug, v.title, count(*) filter (where dv.source = 'mcp')::int as "aiViews", count(*) filter (where dv.source <> 'mcp')::int as "humanViews", count(*)::int as total
    from document_views dv join documents d on d.id = dv.document_id join document_variants v on v.document_id = d.id and v.language = d.default_language
    where dv.created_at > ${since} group by d.id, d.slug, v.title order by total desc limit 15`)).rows;
  const zeroResults = (await c.tx.execute(sql`
    select lower(query) as query, count(*)::int as count, max(created_at) as "lastAt", array_agg(distinct source) as sources
    from search_queries where result_count = 0 and created_at > ${since} group by lower(query) order by count desc limit 25`)).rows;
  const neverViewed = (await c.tx.execute(sql`
    select d.id, d.slug, v.title, v.published_at as "publishedAt", s.name as "spaceName"
    from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language and v.published_version_id is not null
    join spaces s on s.id = d.space_id
    where d.status = 'active' and not exists (select 1 from document_views x where x.document_id = d.id)
    order by v.published_at nulls last limit 25`)).rows;
  const approval = (await c.tx.execute(sql`
    select coalesce(avg(extract(epoch from (v.published_at - v.submitted_at)) / 3600), 0)::float as "avgHours", count(*)::int as published
    from versions v where v.published_at > ${since} and v.submitted_at is not null`)).rows[0];
  const searches = (await c.tx.execute(sql`
    select date_trunc('day', created_at)::date as day, count(*)::int as total, count(*) filter (where result_count = 0)::int as "zeroResults",
      count(*) filter (where source = 'mcp')::int as mcp
    from search_queries where created_at > ${since} group by 1 order by 1`)).rows;
  const totals = (await c.tx.execute(sql`select
      (select count(*)::int from documents where status = 'active') as documents,
      (select count(*)::int from document_variants where published_version_id is not null) as published,
      (select count(*)::int from versions where state = 'in_review') as "inReview",
      (select count(*)::int from documents where status = 'active' and review_due_at < now()) as overdue,
      (select count(*)::int from search_queries where created_at > ${since}) as searches,
      (select count(*)::int from search_queries where created_at > ${since} and source = 'mcp') as "mcpSearches"`)).rows[0];
  const overdueReviews = (await c.tx.execute(sql`
    select d.id, d.slug, v.title, d.review_due_at as "reviewDueAt", s.name as "spaceName", u.name as "ownerName",
      (extract(epoch from (now() - d.review_due_at)) / 86400)::int as "daysOverdue"
    from documents d join document_variants v on v.document_id = d.id and v.language = d.default_language
    join spaces s on s.id = d.space_id left join users u on u.id = d.owner_id
    where d.status = 'active' and d.review_due_at < now()
    order by d.review_due_at asc limit 50`)).rows;
  return { days, totals, topDocs, zeroResults, neverViewed, approval, searches, overdueReviews };
}

export interface AuditFilter { action?: string; actorId?: string; resourceId?: string; from?: string; to?: string; limit?: number; before?: number }

export async function listAudit(c: Ctx, f: AuditFilter = {}) {
  requireAdmin(c);
  const conds = [];
  if (f.action) conds.push(like(auditEvents.action, `${f.action}%`));
  if (f.actorId) conds.push(eq(auditEvents.actorId, f.actorId));
  if (f.resourceId) conds.push(eq(auditEvents.resourceId, f.resourceId));
  if (f.from) conds.push(gte(auditEvents.createdAt, new Date(f.from)));
  if (f.to) conds.push(lte(auditEvents.createdAt, new Date(f.to)));
  if (f.before) conds.push(lt(auditEvents.id, f.before));
  const rows = await c.tx.select().from(auditEvents).where(conds.length ? and(...conds) : undefined).orderBy(desc(auditEvents.id)).limit(Math.min(f.limit ?? 100, 5000));
  const names = (await c.tx.execute(sql`select id, name from users`)).rows as any[];
  const sas = (await c.tx.execute(sql`select id::text, name from service_accounts`)).rows as any[];
  const nameOf = (t: string, id: string | null) => !id ? null : (t === 'service_account' ? sas : names).find((x) => x.id === id)?.name ?? null;
  return rows.map((r) => ({ ...r, actorName: nameOf(r.actorType, r.actorId) }));
}

export async function exportAudit(c: Ctx, f: AuditFilter, format: 'csv' | 'json') {
  const rows = await listAudit(c, { ...f, limit: 5000 });
  if (format === 'json') return JSON.stringify(rows, null, 2);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['id', 'createdAt', 'actorType', 'actorId', 'actorName', 'action', 'resourceType', 'resourceId', 'ip', 'data'];
  return [head.join(','), ...rows.map((r: any) => head.map((h) => esc(h === 'data' ? JSON.stringify(r.data) : h === 'createdAt' ? r.createdAt.toISOString() : r[h])).join(','))].join('\n');
}
