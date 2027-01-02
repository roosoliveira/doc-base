/**
 * Busca Híbrida (D27): full-text (Postgres) + vetorial (pgvector), fundidas por RRF.
 * O filtro de permissão é aplicado DENTRO da consulta pelo RLS (chunks/documents),
 * nunca como pós-filtro; hnsw.iterative_scan evita perda de recall com o filtro.
 */
import { searchQueries, tenants, sql } from '@docbase/db';
import { eq } from 'drizzle-orm';
import { ftsConfig } from '@docbase/shared';
import type { Ctx } from './context.js';
import { subjectId } from './context.js';
import { embedQuery, embeddingProvider } from './embeddings.js';

export interface SearchInput {
  query: string; spaceIds?: string[]; /** Coleções (cada uma com a subárvore) */ collectionIds?: string[]; typeKeys?: string[]; tags?: string[]; audience?: string; criticality?: string;
  language?: string; custom?: Record<string, unknown>; limit?: number;
}

export interface SearchHit {
  chunkId: string; documentId: string; slug: string; title: string; headingPath: string[]; anchor: string | null; content: string; score: number;
  spaceId: string; spaceName: string; typeKey: string; typeName: string; language: string; version: number;
  metadata: any; reviewOverdue: boolean; publishedAt: string;
}

const arr = (xs: string[]) => `{${xs.map((x) => `"${x.replace(/["\\]/g, '\\$&')}"`).join(',')}}`;

export async function search(c: Ctx, input: SearchInput, opts: { log?: boolean } = { log: true }): Promise<{ hits: SearchHit[]; total: number }> {
  const [t] = await c.tx.select({ lang: tenants.defaultLanguage }).from(tenants).where(eq(tenants.id, c.tenantId));
  const cfg = ftsConfig(input.language ?? t.lang);
  const limit = Math.min(input.limit ?? 10, 50);
  const provider = embeddingProvider();
  const emb = `[${(await embedQuery(input.query)).join(',')}]`;

  const f = [sql`d.status = 'active'`, sql`s.archived_at is null`];
  if (input.spaceIds?.length) f.push(sql`d.space_id = any(${arr(input.spaceIds)}::uuid[])`);
  if (input.collectionIds?.length) f.push(sql`d.collection_id in (select collection_subtree(x) from unnest(${arr(input.collectionIds)}::uuid[]) x)`);
  if (input.typeKeys?.length) f.push(sql`dt.key = any(${arr(input.typeKeys)}::text[])`);
  if (input.tags?.length) f.push(sql`coalesce(v.metadata->'tags','[]'::jsonb) ?| ${arr(input.tags)}::text[]`);
  if (input.audience) f.push(sql`v.metadata->>'audience' = ${input.audience}`);
  if (input.criticality) f.push(sql`v.metadata->>'criticality' = ${input.criticality}`);
  if (input.custom && Object.keys(input.custom).length) f.push(sql`coalesce(v.metadata->'custom','{}'::jsonb) @> ${JSON.stringify(input.custom)}::jsonb`);
  if (input.language) {
    f.push(sql`(c.language = ${input.language} or (c.language = d.default_language and not exists (
      select 1 from document_variants x where x.document_id = d.id and x.language = ${input.language} and x.published_version_id is not null)))`);
  } else f.push(sql`c.language = d.default_language`);
  const where = sql.join(f, sql` and `);
  const base = sql`from chunks c join documents d on d.id = c.document_id join spaces s on s.id = d.space_id
    join versions v on v.id = c.version_id join document_types dt on dt.id = d.type_id`;

  await c.tx.execute(sql`set local hnsw.iterative_scan = 'relaxed_order'`);
  await c.tx.execute(sql`set local hnsw.ef_search = 100`);
  const r = await c.tx.execute(sql`
    with q as (select replace(plainto_tsquery(${cfg}::regconfig, unaccent(${input.query}))::text, '&', '|')::tsquery as q),
    fts as (
      select c.id, row_number() over (order by ts_rank_cd(c.tsv, q.q) desc) as r
      ${base}, q where q.q <> ''::tsquery and c.tsv @@ q.q and ${where}
      limit 40
    ),
    vec0 as (
      select c.id, 1 - (c.embedding <=> ${emb}::vector) as sim
      ${base} where ${where}
      order by c.embedding <=> ${emb}::vector limit 40
    ),
    vec as (select id, sim, row_number() over (order by sim desc) as r from vec0 where sim >= ${provider.minSimilarity}),
    fused as (
      select id, sum(1.0 / (60 + r)) as score from (select id, r from fts union all select id, r from vec) x group by id
    )
    select c.id as "chunkId", d.id as "documentId", d.slug, v.title, c.heading_path as "headingPath", c.anchor, c.content, f.score::float as score,
      s.id as "spaceId", s.name as "spaceName", dt.key as "typeKey", dt.name as "typeName", c.language, v.number as version,
      v.metadata, (d.review_due_at is not null and d.review_due_at < now()) as "reviewOverdue", v.published_at as "publishedAt"
    from fused f join chunks c on c.id = f.id join documents d on d.id = c.document_id join spaces s on s.id = d.space_id
    join versions v on v.id = c.version_id join document_types dt on dt.id = d.type_id
    order by f.score desc limit ${limit}`);
  const hits = r.rows as unknown as SearchHit[];
  if (opts.log !== false && c.subject.type !== 'public') {
    const { query, ...filters } = input;
    await c.tx.insert(searchQueries).values({ tenantId: c.tenantId, actorType: c.subject.type, actorId: subjectId(c.subject) || null, source: (c.source === 'public' ? 'api' : c.source) ?? 'ui', query, filters, resultCount: hits.length });
  }
  return { hits, total: hits.length };
}
