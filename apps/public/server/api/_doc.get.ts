import type { DocPage, SiteHome } from '#shared/types/site';
import { flattenTree } from '#shared/utils/slug';

/** Proxy + render: documento publicado já convertido em HTML no servidor (SSR/SEO). */
export default defineEventHandler(async (event): Promise<DocPage> => {
  const ref = siteRefFromQuery(event);
  const q = getQuery(event);
  const docSlug = typeof q.doc === 'string' ? q.doc : '';
  if (!docSlug) throw createError({ statusCode: 404, statusMessage: 'Documento não encontrado', data: { error: { code: 'not_found' } } });
  const lang = typeof q.lang === 'string' && q.lang ? q.lang : undefined;
  const path = sitePath(ref);

  const [home, docRes] = await Promise.all([
    apiGet<SiteHome>(event, path),
    apiGet<{ site: SiteHome['site']; document: any }>(event, `${path}/docs/${encodeURIComponent(docSlug)}`, { lang }),
  ]);

  const base = 'site' in ref ? `/s/${ref.site}` : '';
  const imgSite = 'site' in ref ? ref.site : '_';
  const d = docRes.document;
  const { html, toc, excerpt } = renderDocument(d.published?.contentJson, { tree: home.tree, base, imgSite });

  const flat = flattenTree(home.tree);
  const idx = flat.findIndex((x) => x.slug === d.slug);
  const prev = idx > 0 ? flat[idx - 1]! : null;
  const next = idx >= 0 && idx < flat.length - 1 ? flat[idx + 1]! : null;

  return {
    site: docRes.site ?? home.site,
    tree: home.tree,
    base,
    imgSite,
    document: {
      id: d.id,
      slug: d.slug,
      title: d.title,
      type: d.type,
      language: d.language,
      variants: d.variants ?? [],
      collection: d.collection ?? null,
      published: { number: d.published?.number, publishedAt: d.published?.publishedAt, metadata: d.published?.metadata ?? null },
    },
    html,
    toc,
    excerpt,
    prev: prev && { slug: prev.slug, title: prev.title },
    next: next && { slug: next.slug, title: next.title },
  };
});
