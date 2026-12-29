const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const FOLD: Record<string, string> = { a: 'aàáâãä', e: 'eèéêë', i: 'iìíîï', o: 'oòóôõö', u: 'uùúûü', c: 'cç', n: 'nñ' };
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'um', 'uma', 'para', 'com', 'por', 'que', 'the', 'and', 'los', 'las', 'del']);

/** HTML seguro com os termos da busca destacados (<mark>), ignorando acentos */
export function highlight(text: string, query: string): string {
  const safe = escapeHtml(text);
  const terms = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
  if (!terms.length) return safe;
  const pattern = terms
    .map((w) => [...w].map((ch) => (FOLD[ch] ? `[${FOLD[ch]}${FOLD[ch].toUpperCase()}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join(''))
    .join('|');
  return safe.replace(new RegExp(`(${pattern})`, 'gi'), '<mark class="rounded-sm bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-500/30">$1</mark>');
}

/** Remove sintaxe Markdown básica de um trecho para exibição */
export function stripMd(md: string) {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '[$1]')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?(\[![A-Z]+\]\s*)?/gm, '')
    .replace(/[*_`~]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
