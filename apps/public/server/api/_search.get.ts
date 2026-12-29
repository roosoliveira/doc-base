import type { SearchHit } from '#shared/types/site';

/** Proxy da busca do site público */
export default defineEventHandler(async (event) => {
  const ref = siteRefFromQuery(event);
  const q = String(getQuery(event).q ?? '').trim().slice(0, 200);
  if (q.length < 2) return [] as SearchHit[];
  const hits = await apiGet<SearchHit[]>(event, `${sitePath(ref)}/search`, { q });
  return (Array.isArray(hits) ? hits : []).map((h) => ({
    ...h,
    headingPath: Array.isArray(h.headingPath) ? h.headingPath : [],
    anchor: typeof h.anchor === 'string' && h.anchor ? h.anchor : null,
    snippet: plainSnippet(h.snippet ?? ''),
  }));
});

/** O trecho vem em Markdown: remove a marcação para exibir como texto. */
function plainSnippet(md: string) {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|~~|`)/g, '')
    .replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+\.\s+|>\s?)/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
