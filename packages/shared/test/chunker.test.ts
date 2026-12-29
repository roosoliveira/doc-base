import { describe, it, expect } from 'vitest';
import { chunkMarkdown, headingSlug, plainHeading } from '../src/index.js';

describe('âncoras dos trechos', () => {
  it('seguem o mesmo id do HTML público, inclusive títulos repetidos e com marcação', () => {
    const md = '## Prazo\n\nA\n\n## Prazo\n\nB\n\n### **Exceções** e [cupons](https://x)\n\nC\n\n##### Detalhe\n\nD';
    const ch = chunkMarkdown('Doc', md);
    expect(ch.map((c) => c.anchor)).toEqual(['prazo', 'prazo-1', 'excecoes-e-cupons', 'excecoes-e-cupons']);
    expect(ch[2].headingPath).toEqual(['Doc', 'Prazo', 'Exceções e cupons']);
  });
  it('texto antes do primeiro título não tem âncora', () => {
    expect(chunkMarkdown('Doc', 'Intro\n\n## A\n\nx')[0].anchor).toBeNull();
  });
  it('helpers', () => {
    expect(headingSlug('Política de Ação!')).toBe('politica-de-acao');
    expect(plainHeading('Use `npm` e *itálico* \\#1')).toBe('Use npm e itálico #1');
  });
});
