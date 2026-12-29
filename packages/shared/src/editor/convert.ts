/**
 * Conversões HTML/Markdown → JSON TipTap (importação, propostas de IA via MCP)
 * e JSON → HTML (PDF, site público). Funciona no Node (happy-dom) e no browser.
 */
import { generateJSON, generateHTML } from '@tiptap/html';
import { marked } from 'marked';
import { Window } from 'happy-dom';
import { docbaseExtensions, type PMNode } from './extensions.js';

const exts = docbaseExtensions();

function transformHtml(html: string): string {
  const window = new Window();
  const document = window.document;
  document.body.innerHTML = html;
  // imagens internas
  for (const img of Array.from(document.querySelectorAll('img'))) {
    const src = img.getAttribute('src') ?? '';
    const m = src.match(/^docbase:\/\/image\/([\w-]+)/);
    if (m) {
      img.setAttribute('data-image-id', m[1]);
      img.setAttribute('src', `docbase://image/${m[1]}`);
    }
    // imagem dentro de parágrafo → bloco
    const p = img.parentElement;
    if (p && p.tagName === 'P' && p.childNodes.length === 1) p.replaceWith(img);
  }
  // links para documentos e @menções (docbase://user/<id>)
  for (const a of Array.from(document.querySelectorAll('a'))) {
    const href = a.getAttribute('href') ?? '';
    const m = href.match(/^docbase:\/\/document\/([\w-]+)/);
    if (m) {
      a.setAttribute('data-doc-link', '');
      a.setAttribute('data-document-id', m[1]);
    }
    const u = href.match(/^docbase:\/\/user\/([\w-]+)/);
    if (u) {
      const span = document.createElement('span');
      span.setAttribute('data-user-mention', '');
      span.setAttribute('data-user-id', u[1]);
      span.textContent = `@${(a.textContent ?? '').replace(/^@/, '')}`;
      a.replaceWith(span);
    }
  }
  // callouts estilo GitHub: <blockquote><p>[!WARNING] ...
  for (const bq of Array.from(document.querySelectorAll('blockquote'))) {
    const first = bq.querySelector('p');
    const m = first?.innerHTML.match(/^\s*\[!(\w+)\]\s*(<br>)?\s*/i);
    if (first && m) {
      first.innerHTML = first.innerHTML.slice(m[0].length);
      if (!first.textContent?.trim() && !first.querySelector('img')) first.remove();
      const div = document.createElement('div');
      div.setAttribute('data-callout', '');
      div.setAttribute('data-variant', m[1].toLowerCase());
      div.innerHTML = bq.innerHTML;
      bq.replaceWith(div);
    }
  }
  // listas de tarefas do marked: <li><input type=checkbox> texto
  for (const ul of Array.from(document.querySelectorAll('ul'))) {
    const items = Array.from(ul.children).filter((c) => c.tagName === 'LI');
    if (items.length && items.every((li) => li.querySelector(':scope > input[type=checkbox], :scope > p > input[type=checkbox]'))) {
      ul.setAttribute('data-type', 'taskList');
      for (const li of items) {
        const cb = li.querySelector('input[type=checkbox]')!;
        li.setAttribute('data-type', 'taskItem');
        li.setAttribute('data-checked', cb.hasAttribute('checked') ? 'true' : 'false');
        cb.remove();
        if (!li.querySelector('p')) li.innerHTML = `<p>${li.innerHTML.trim()}</p>`;
      }
    }
  }
  const out = document.body.innerHTML;
  window.close();
  return out;
}

export function htmlToJson(html: string): PMNode {
  return generateJSON(transformHtml(html), exts) as PMNode;
}

export function markdownToJson(md: string): PMNode {
  const html = marked.parse(md, { gfm: true, async: false }) as string;
  return htmlToJson(html);
}

/** Renderiza HTML; `imageUrl` resolve imageId → URL acessível */
export function jsonToHtml(doc: PMNode, imageUrl?: (id: string) => string): string {
  let html = generateHTML(doc as any, exts);
  if (imageUrl) {
    html = html.replace(/<img([^>]*?)data-image-id="([\w-]+)"([^>]*)>/g, (_m, a, id, b) => {
      const attrs = `${a}${b}`.replace(/\ssrc="[^"]*"/, '');
      return `<img${attrs} src="${imageUrl(id)}" data-image-id="${id}">`;
    });
  }
  return html;
}
