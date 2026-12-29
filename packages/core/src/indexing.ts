/**
 * Indexação (worker, pool de sistema, sempre filtrando por tenant_id):
 * Trechos por heading → embeddings (cache) → tsvector ponderado (título/headings A, corpo B).
 * Apenas Versões Publicadas de documentos ativos em espaços não arquivados (invariante 3).
 */
import { systemDb, chunks, sql } from '@docbase/db';
import { chunkMarkdown, ftsConfig } from '@docbase/shared';
import { embedDocuments, contentHash } from './embeddings.js';
import { randomUUID } from 'node:crypto';

/** Imagens viram texto pesquisável a partir do alt text */
export const mdForIndex = (md: string) =>
  md.replace(/!\[([^\]]*)\]\(docbase:\/\/image\/[\w-]+\)/g, (_m, alt) => (alt ? `[Imagem: ${alt}]` : ''))
    .replace(/\[([^\]]*)\]\(docbase:\/\/document\/[\w-]+\)/g, '$1');

export async function indexDocument(tenantId: string, documentId: string) {
  const db = systemDb();
  const rows = (await db.execute(sql`
    select v.id as version_id, v.variant_id, v.language, v.title, v.content_md
    from documents d
    join spaces s on s.id = d.space_id and s.archived_at is null
    join document_variants dv on dv.document_id = d.id
    join versions v on v.id = dv.published_version_id
    where d.tenant_id = ${tenantId} and d.id = ${documentId} and d.status = 'active'`)).rows as any[];

  const prepared: { variantId: string; versionId: string; language: string; ordinal: number; headingPath: string[]; anchor: string | null; content: string; embedText: string }[] = [];
  for (const r of rows) {
    for (const ch of chunkMarkdown(r.title, mdForIndex(r.content_md ?? ''))) {
      prepared.push({ variantId: r.variant_id, versionId: r.version_id, language: r.language, ordinal: ch.ordinal, headingPath: ch.headingPath, anchor: ch.anchor, content: ch.content, embedText: `${ch.headingPath.join(' › ')}\n\n${ch.content}` });
    }
  }
  const vectors = await embedDocuments(prepared.map((p) => p.embedText));
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from chunks where tenant_id = ${tenantId} and document_id = ${documentId}`);
    for (let i = 0; i < prepared.length; i++) {
      const p = prepared[i];
      const cfg = ftsConfig(p.language);
      await tx.execute(sql`insert into chunks (id, tenant_id, document_id, variant_id, version_id, language, ordinal, heading_path, anchor, content, content_hash, tsv, embedding)
        values (${randomUUID()}, ${tenantId}, ${documentId}, ${p.variantId}, ${p.versionId}, ${p.language}, ${p.ordinal}, ${`{${p.headingPath.map((h) => `"${h.replace(/["\\]/g, '\\$&')}"`).join(',')}}`}::text[],
          ${p.anchor}, ${p.content}, ${contentHash(p.embedText)},
          setweight(to_tsvector(${cfg}::regconfig, unaccent(${p.headingPath.join(' ')})), 'A') || setweight(to_tsvector(${cfg}::regconfig, unaccent(${p.content})), 'B'),
          ${`[${vectors[i].join(',')}]`}::vector)`);
    }
  });
  return { chunks: prepared.length };
}

export async function unindexDocument(tenantId: string, documentId: string) {
  await systemDb().execute(sql`delete from chunks where tenant_id = ${tenantId} and document_id = ${documentId}`);
}

/** Reindexa todos os documentos de um Espaço (ex.: espaço arquivado/desarquivado) */
export async function reindexSpace(tenantId: string, spaceId: string) {
  const docs = (await systemDb().execute(sql`select id from documents where tenant_id = ${tenantId} and space_id = ${spaceId}`)).rows as any[];
  for (const d of docs) await indexDocument(tenantId, d.id);
}
export { chunks };
