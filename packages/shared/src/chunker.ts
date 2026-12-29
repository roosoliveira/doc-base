/**
 * Divide o Markdown de uma Versão Publicada em Trechos por heading, guardando o
 * caminho de títulos. Trechos longos são subdivididos por parágrafo.
 */
export interface Chunk { ordinal: number; headingPath: string[]; anchor: string | null; content: string }

/** Slug de âncora de um título. O Site Público usa a mesma função para os ids dos h1–h4. */
export function headingSlug(text: string): string {
  return (
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/&[a-z]+;|&#\d+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim()
      .replace(/\s+/g, '-').replace(/-+/g, '-') || 'secao'
  );
}

/** Gera ids únicos na ordem do documento: repetidos ganham sufixo -1, -2… */
export function headingSlugger() {
  const used = new Map<string, number>();
  return (text: string) => {
    let id = headingSlug(text);
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    return id;
  };
}

/** Texto visível de um título em Markdown (sem marcas inline) */
export const plainHeading = (s: string) => s
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/(\*\*|__|~~|`)/g, '').replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, '$1$2')
  .replace(/\\([\\`*_{}\[\]()#+\-.!~|>])/g, '$1').trim();

const MAX = 1800;

export function chunkMarkdown(title: string, md: string): Chunk[] {
  const lines = md.split('\n');
  const sections: { path: string[]; anchor: string | null; body: string[] }[] = [];
  const stack: { level: number; text: string; anchor: string | null }[] = [];
  const slug = headingSlugger();
  let current = { path: [title], anchor: null as string | null, body: [] as string[] };
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^(#{1,6})\s+(.*)$/);
    if (m) {
      if (current.body.join('').trim()) sections.push(current);
      const level = m[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      const text = plainHeading(m[2].trim());
      // o HTML público só dá id a h1–h4; h5/h6 apontam para o título ancestral
      stack.push({ level, text, anchor: level <= 4 ? slug(text) : null });
      const anchor = [...stack].reverse().find((s) => s.anchor)?.anchor ?? null;
      current = { path: [title, ...stack.map((s) => s.text)], anchor, body: [] };
    } else current.body.push(line);
  }
  if (current.body.join('').trim()) sections.push(current);

  const out: Chunk[] = [];
  for (const s of sections) {
    const text = s.body.join('\n').trim();
    if (text.length <= MAX) {
      out.push({ ordinal: out.length, headingPath: s.path, anchor: s.anchor, content: text });
      continue;
    }
    let buf = '';
    for (const para of text.split(/\n{2,}/)) {
      if ((buf + '\n\n' + para).length > MAX && buf) {
        out.push({ ordinal: out.length, headingPath: s.path, anchor: s.anchor, content: buf.trim() });
        buf = '';
      }
      buf += (buf ? '\n\n' : '') + para;
    }
    if (buf.trim()) out.push({ ordinal: out.length, headingPath: s.path, anchor: s.anchor, content: buf.trim() });
  }
  if (!out.length) out.push({ ordinal: 0, headingPath: [title], anchor: null, content: title });
  return out;
}
