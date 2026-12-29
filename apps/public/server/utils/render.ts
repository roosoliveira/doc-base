import { jsonToHtml } from '@docbase/shared/convert';
import type { SiteTree, TocItem } from '#shared/types/site';
import { headingSlug } from '#shared/utils/slug';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
export function htmlToText(html: string): string {
  return html
    .replace(/<\/?(strong|em|b|i|u|s|a|code|span|mark|sub|sup)\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_m, e) => ENTITIES[e] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeAttr(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export interface RenderOptions {
  tree: SiteTree;
  base: string;
  imgSite: string;
}

/** contentJson → HTML pronto para o site público + sumário (h2/h3). */
export function renderDocument(contentJson: unknown, opts: RenderOptions): { html: string; toc: TocItem[]; excerpt: string } {
  let html = '';
  try {
    html = contentJson ? jsonToHtml(contentJson as any, (id) => `/_img/${encodeURIComponent(opts.imgSite)}/${encodeURIComponent(id)}`) : '';
  } catch (e) {
    console.error('[public] falha ao renderizar documento', e);
    html = '<p><em>Não foi possível exibir este conteúdo.</em></p>';
  }

  // nunca renderizar <script> (nem handlers inline)
  html = html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<\/?script\b[^>]*>/gi, '');

  // links entre documentos: resolve pelo id na árvore do site
  const byId = new Map<string, string>();
  for (const d of [...opts.tree.documents, ...opts.tree.collections.flatMap((c) => c.documents)]) byId.set(d.id, d.slug);
  html = html.replace(/<a\b([^>]*\bdata-doc-link\b[^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, label: string) => {
    const id = attrs.match(/data-document-id="([^"]*)"/)?.[1];
    const slug = id ? byId.get(id) : undefined;
    if (slug) return `<a href="${escapeAttr(`${opts.base}/${slug}`)}" class="doc-link" data-doc-link>${label}</a>`;
    return `<span class="doc-link-unavailable">${label}</span>`;
  });

  // menções de usuário: texto simples
  html = html.replace(/<span\b[^>]*\bdata-user-mention\b[^>]*>([\s\S]*?)<\/span>/gi, '<span class="mention">$1</span>');

  // links externos abrem em nova aba
  html = html.replace(/<a\b(?![^>]*data-doc-link)([^>]*\bhref="https?:\/\/[^"]*"[^>]*)>/gi, (m, attrs: string) =>
    /target=/.test(attrs) ? m : `<a${attrs.replace(/\s(rel|target)="[^"]*"/g, '')} target="_blank" rel="noopener noreferrer">`,
  );

  // checkboxes de lista de tarefas são somente leitura
  html = html.replace(/<input\b([^>]*type="checkbox"[^>]*)>/gi, (_m, a: string) => `<input${a.replace(/\sdisabled(="[^"]*")?/g, '')} disabled>`);

  // imagens: carregamento preguiçoso
  html = html.replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');

  // tabelas com rolagem horizontal
  html = html.replace(/<table\b/gi, '<div class="table-wrap"><table').replace(/<\/table>/gi, '</table></div>');

  // âncoras para h2/h3 (e h4) + sumário
  const toc: TocItem[] = [];
  const used = new Map<string, number>();
  html = html.replace(/<h([1-4])\b([^>]*)>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, attrs: string, inner: string) => {
    const text = htmlToText(inner);
    let id = headingSlug(text);
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    const level = Number(lvl);
    if (level === 2 || level === 3) toc.push({ id, text, level });
    const cleanAttrs = attrs.replace(/\sid="[^"]*"/, '');
    return `<h${lvl}${cleanAttrs} id="${id}"><a class="heading-anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${inner}</h${lvl}>`;
  });

  const firstP = html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '';
  let excerpt = htmlToText(firstP);
  if (excerpt.length > 180) excerpt = excerpt.slice(0, 177).replace(/\s+\S*$/, '') + '…';

  return { html, toc, excerpt };
}
