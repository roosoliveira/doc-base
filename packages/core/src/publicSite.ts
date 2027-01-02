/** Site Público por Espaço (D42): só leitura, só versões publicadas, sujeito 'public' (RLS). */
import { systemDb, spaces, tenants, sql } from '@docbase/db';
import { and, eq } from 'drizzle-orm';
import { notFound } from '@docbase/shared';
import type { TenantContext } from './context.js';
import { run } from './context.js';
import { spaceTree } from './spaces.js';
import { getDocumentBySlug } from './documents.js';
import { search } from './search.js';
import { imageUrl } from './images.js';

export async function resolveSite(by: { slug?: string; domain?: string }) {
  const r = await systemDb().execute(sql`select s.id as "spaceId", s.tenant_id as "tenantId", s.name, s.description, s.public_site as cfg, t.name as "tenantName", t.theme, t.status
    from spaces s join tenants t on t.id = s.tenant_id
    where coalesce((s.public_site->>'enabled')::boolean, false) and s.archived_at is null and t.status = 'active'
      and ${by.domain ? sql`lower(s.public_site->>'domain') = lower(${by.domain})` : sql`s.public_site->>'slug' = ${by.slug ?? ''}`}
    limit 1`);
  const site = r.rows[0] as any;
  if (!site) throw notFound('Site');
  const ctx: TenantContext = { tenantId: site.tenantId, tenantRole: 'none', subject: { type: 'public' }, source: 'public' };
  return { site, ctx };
}

export async function siteHome(by: { slug?: string; domain?: string }) {
  const { site, ctx } = await resolveSite(by);
  const tree = await run(ctx, (c) => spaceTree(c, site.spaceId));
  // só campos públicos (nada de estado interno de revisão/rascunho)
  const pub = (d: any) => ({ id: d.id, slug: d.slug, title: d.title, typeKey: d.typeKey, typeName: d.typeName, typeIcon: d.typeIcon, published: !!d.published, publishedNumber: d.publishedNumber, updatedAt: d.updatedAt });
  return { site: publicSiteInfo(site), tree: { collections: tree.collections.map((c: any) => ({ id: c.id, parentId: c.parentId ?? null, depth: c.depth ?? 1, name: c.name, slug: c.slug, documents: (c.documents ?? []).map(pub) })), documents: tree.documents.map(pub) } };
}

export async function siteDocument(by: { slug?: string; domain?: string }, docSlug: string, language?: string) {
  const { site, ctx } = await resolveSite(by);
  const doc = await run(ctx, (c) => getDocumentBySlug(c, docSlug, language));
  if (doc.spaceId !== site.spaceId || !doc.published) throw notFound('Documento');
  return { site: publicSiteInfo(site), document: { id: doc.id, slug: doc.slug, title: doc.title, type: { name: doc.type.name, key: doc.type.key }, language: doc.language, variants: doc.variants.filter((v) => v.published), collection: doc.collection, published: { number: doc.published.number, publishedAt: doc.published.publishedAt, contentJson: doc.published.contentJson, metadata: doc.published.metadata } } };
}

export async function siteSearch(by: { slug?: string; domain?: string }, q: string) {
  const { site, ctx } = await resolveSite(by);
  const r = await run(ctx, (c) => search(c, { query: q, spaceIds: [site.spaceId], limit: 10 }, { log: false }));
  return r.hits.map((h) => ({ slug: h.slug, title: h.title, headingPath: h.headingPath, anchor: h.anchor, snippet: h.content.slice(0, 240) }));
}

export async function siteImageUrl(by: { slug?: string; domain?: string }, imageId: string) {
  const { ctx } = await resolveSite(by);
  return run(ctx, (c) => imageUrl(c, imageId, 600));
}

function publicSiteInfo(site: any) {
  return { name: site.cfg?.theme?.title ?? site.name, description: site.description, tenantName: site.tenantName, slug: site.cfg?.slug, theme: { accentColor: site.cfg?.theme?.accentColor ?? site.theme?.accentColor ?? '#4f46e5', font: site.cfg?.theme?.font ?? 'inter', logoImageId: site.cfg?.theme?.logoImageId ?? site.theme?.logoImageId ?? null } };
}
export { spaces, tenants, and, eq };
