import type { SiteHome } from '#shared/types/site';

/** Proxy: dados do site (tema + árvore) */
export default defineEventHandler(async (event) => {
  const ref = siteRefFromQuery(event);
  const data = await apiGet<SiteHome>(event, sitePath(ref));
  const base = 'site' in ref ? `/s/${ref.site}` : '';
  return { ...data, base, imgSite: 'site' in ref ? ref.site : '_' };
});
