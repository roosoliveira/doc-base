import { describe, it, expect } from 'vitest';
import { markdownToJson, jsonToHtml } from '../src/editor/convert.js';
import { toMarkdown, extractDocLinks, fillPlaceholders } from '../src/editor/markdown.js';
import { chunkMarkdown } from '../src/chunker.js';

const md = `# Atendimento

Texto **forte** e *itálico* com [link](https://x.com).

> [!WARNING]
> Nunca prometa prazo.

- [x] feito
- [ ] pendente

1. um
2. dois

| A | B |
| --- | --- |
| 1 | 2 |

![logo da empresa](docbase://image/11111111-1111-1111-1111-111111111111)

Veja [Política](docbase://document/22222222-2222-2222-2222-222222222222).
`;

describe('conversões markdown ↔ json', () => {
  it('ida e volta preserva a estrutura', () => {
    const json = markdownToJson(md);
    const types = json.content!.map((n) => n.type);
    expect(types).toContain('callout');
    expect(types).toContain('taskList');
    expect(types).toContain('table');
    expect(types).toContain('image');
    const back = toMarkdown(json);
    expect(back).toContain('> [!WARNING]');
    expect(back).toContain('- [x] feito');
    expect(back).toContain('![logo da empresa](docbase://image/11111111-1111-1111-1111-111111111111)');
    expect(back).toContain('[Política](docbase://document/22222222-2222-2222-2222-222222222222)');
    expect(back).toContain('| A | B |');
    expect(extractDocLinks(json)).toEqual(['22222222-2222-2222-2222-222222222222']);
    expect(jsonToHtml(json, (id) => `/img/${id}`)).toContain('src="/img/11111111-1111-1111-1111-111111111111"');
  });
  it('placeholders', () => {
    const j = fillPlaceholders(markdownToJson('Olá {{nome_empresa}}'), { nome_empresa: 'ACME' });
    expect(toMarkdown(j)).toContain('Olá ACME');
  });
  it('chunks por heading', () => {
    const c = chunkMarkdown('Doc', '# A\n\ntexto a\n\n## B\n\ntexto b\n\n# C\n\ntexto c');
    expect(c.map((x) => x.headingPath)).toEqual([['Doc', 'A'], ['Doc', 'A', 'B'], ['Doc', 'C']]);
  });
});
