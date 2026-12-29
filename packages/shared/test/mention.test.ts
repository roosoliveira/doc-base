import { describe, it, expect } from 'vitest';
import { markdownToJson, jsonToHtml } from '../src/editor/convert.js';
import { toMarkdown, extractUserMentions } from '../src/editor/markdown.js';
import type { PMNode } from '../src/editor/extensions.js';

const UID = '33333333-3333-3333-3333-333333333333';
const doc: PMNode = {
  type: 'doc',
  content: [{
    type: 'paragraph',
    content: [
      { type: 'text', text: 'Fale com ' },
      { type: 'userMention', attrs: { userId: UID, label: 'Ana Souza' } },
      { type: 'text', text: ' sobre reembolsos.' },
    ],
  }],
};

describe('@menção de usuário no conteúdo', () => {
  it('vira markdown legível com referência ao usuário', () => {
    expect(toMarkdown(doc)).toBe(`Fale com [@Ana Souza](docbase://user/${UID}) sobre reembolsos.\n`);
  });

  it('ida e volta markdown → json preserva o nó', () => {
    const json = markdownToJson(toMarkdown(doc));
    const inline = json.content![0].content!;
    const m = inline.find((n) => n.type === 'userMention');
    expect(m?.attrs).toMatchObject({ userId: UID, label: 'Ana Souza' });
    expect(inline.some((n) => n.marks?.some((mk) => mk.type === 'link'))).toBe(false);
    expect(toMarkdown(json)).toBe(toMarkdown(doc));
    expect(extractUserMentions(json)).toEqual([UID]);
  });

  it('renderiza HTML com @Nome', () => {
    expect(jsonToHtml(doc)).toMatch(new RegExp(`<span[^>]*data-user-mention[^>]*data-user-id="${UID}"[^>]*>@Ana Souza</span>|<span[^>]*data-user-id="${UID}"[^>]*data-user-mention[^>]*>@Ana Souza</span>`));
  });

  it('sem id cai para texto simples', () => {
    const d: PMNode = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'userMention', attrs: { userId: null, label: 'Rita' } }] }] };
    expect(toMarkdown(d)).toBe('@Rita\n');
  });
});
