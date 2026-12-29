/**
 * Serializa o JSON do TipTap/ProseMirror em Markdown (GFM). O Markdown é a forma
 * entregue à IA (MCP), usada nos diffs e na exportação. Referências internas:
 *   imagem   → ![alt](docbase://image/<id>)
 *   doc link → [rótulo](docbase://document/<id>)
 *   menção   → [@Nome](docbase://user/<id>)
 *   callout  → > [!WARNING] ...
 */
import type { PMNode } from './extensions.js';

type Ctx = { listDepth: number };

const esc = (s: string) => s.replace(/([\\`*_[\]])/g, '\\$1');

function inline(nodes: PMNode[] = []): string {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') {
      let t = esc(n.text ?? '');
      const marks = n.marks ?? [];
      const code = marks.find((m) => m.type === 'code');
      if (code) t = '`' + (n.text ?? '') + '`';
      for (const m of marks) {
        if (m.type === 'bold') t = `**${t}**`;
        else if (m.type === 'italic') t = `*${t}*`;
        else if (m.type === 'strike') t = `~~${t}~~`;
        else if (m.type === 'underline') t = `<u>${t}</u>`;
      }
      const link = marks.find((m) => m.type === 'link');
      if (link) t = `[${t}](${link.attrs?.href ?? ''})`;
      out += t;
    } else if (n.type === 'hardBreak') out += '  \n';
    else if (n.type === 'docLink') out += `[${esc(n.attrs?.label || 'documento')}](docbase://document/${n.attrs?.documentId})`;
    else if (n.type === 'userMention') out += mentionMd(n);
    else if (n.type === 'image') out += imageMd(n);
    else if (n.content) out += inline(n.content);
  }
  return out;
}

function mentionMd(n: PMNode) {
  const label = `@${esc(String(n.attrs?.label ?? '').replace(/^@/, ''))}`;
  return n.attrs?.userId ? `[${label}](docbase://user/${n.attrs.userId})` : label;
}

function imageMd(n: PMNode) {
  const alt = (n.attrs?.alt ?? '').replace(/[[\]]/g, '');
  const src = n.attrs?.imageId ? `docbase://image/${n.attrs.imageId}` : n.attrs?.src ?? '';
  return `![${alt}](${src})`;
}

function cellText(cell: PMNode) {
  return (cell.content ?? []).map((p) => inline(p.content)).join(' ').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function block(n: PMNode, ctx: Ctx): string {
  switch (n.type) {
    case 'paragraph':
      return inline(n.content);
    case 'heading':
      return `${'#'.repeat(n.attrs?.level ?? 1)} ${inline(n.content)}`;
    case 'blockquote':
      return blocks(n.content, ctx).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
    case 'callout': {
      const body = blocks(n.content, ctx).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
      return `> [!${String(n.attrs?.variant ?? 'info').toUpperCase()}]\n${body}`;
    }
    case 'codeBlock': {
      const text = (n.content ?? []).map((c) => c.text ?? '').join('');
      return '```' + (n.attrs?.language ?? '') + '\n' + text + '\n```';
    }
    case 'horizontalRule':
      return '---';
    case 'image':
      return imageMd(n);
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return list(n, ctx);
    case 'table': {
      const rows = n.content ?? [];
      if (!rows.length) return '';
      const cells = rows.map((r) => (r.content ?? []).map(cellText));
      const width = Math.max(...cells.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
      return [line(cells[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...cells.slice(1).map(line)].join('\n');
    }
    default:
      return n.content ? blocks(n.content, ctx) : '';
  }
}

function list(n: PMNode, ctx: Ctx): string {
  const indent = '  '.repeat(ctx.listDepth);
  let i = n.attrs?.start ?? 1;
  return (n.content ?? []).map((item) => {
    const bullet = n.type === 'orderedList' ? `${i++}.` : n.type === 'taskList' ? `- [${item.attrs?.checked ? 'x' : ' '}]` : '-';
    const parts = (item.content ?? []).map((c, idx) => {
      if (['bulletList', 'orderedList', 'taskList'].includes(c.type)) return list(c, { listDepth: ctx.listDepth + 1 });
      const text = block(c, ctx);
      return idx === 0 ? text : `${indent}  ${text}`;
    });
    return `${indent}${bullet} ${parts.join('\n')}`;
  }).join('\n');
}

function blocks(nodes: PMNode[] = [], ctx: Ctx): string {
  return nodes.map((n) => block(n, ctx)).filter((s) => s !== '').join('\n\n');
}

export function toMarkdown(doc: PMNode): string {
  return blocks(doc.content ?? [], { listDepth: 0 }).trim() + '\n';
}

/** Ids de documentos referenciados (para backlinks) */
export function extractDocLinks(doc: PMNode): string[] {
  const ids = new Set<string>();
  const walk = (n: PMNode) => {
    if (n.type === 'docLink' && n.attrs?.documentId) ids.add(n.attrs.documentId);
    n.content?.forEach(walk);
  };
  walk(doc);
  return [...ids];
}

/** Ids de usuários mencionados no conteúdo */
export function extractUserMentions(doc: PMNode): string[] {
  const ids = new Set<string>();
  const walk = (n: PMNode) => {
    if (n.type === 'userMention' && n.attrs?.userId) ids.add(n.attrs.userId);
    n.content?.forEach(walk);
  };
  walk(doc);
  return [...ids];
}

/** Ids de imagens referenciadas */
export function extractImageIds(doc: PMNode): string[] {
  const ids = new Set<string>();
  const walk = (n: PMNode) => {
    if (n.type === 'image' && n.attrs?.imageId) ids.add(n.attrs.imageId);
    n.content?.forEach(walk);
  };
  walk(doc);
  return [...ids];
}

/** Imagens sem alt text (alt obrigatório) */
export function imagesMissingAlt(doc: PMNode): string[] {
  const out: string[] = [];
  const walk = (n: PMNode) => {
    if (n.type === 'image' && !(n.attrs?.alt ?? '').trim()) out.push(n.attrs?.imageId ?? n.attrs?.src ?? '?');
    n.content?.forEach(walk);
  };
  walk(doc);
  return out;
}

/** Substitui {{placeholders}} em todos os textos do documento */
export function fillPlaceholders(doc: PMNode, values: Record<string, string>): PMNode {
  const walk = (n: PMNode): PMNode => ({
    ...n,
    ...(n.text !== undefined ? { text: n.text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => values[k] ?? m) } : {}),
    ...(n.content ? { content: n.content.map(walk) } : {}),
  });
  return walk(doc);
}

export function plainText(doc: PMNode): string {
  const parts: string[] = [];
  const walk = (n: PMNode) => {
    if (n.text) parts.push(n.text);
    n.content?.forEach(walk);
  };
  walk(doc);
  return parts.join(' ');
}
