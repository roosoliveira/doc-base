import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

/**
 * Destaca no editor os trechos citados por comentários inline (âncora `{quote}`).
 * Os comentários não alteram o schema: as âncoras são localizadas pelo texto citado.
 */
type Q = { id: string; quote: string };
interface HLState { quotes: Q[]; active: string | null; deco: DecorationSet }
export const commentHighlightKey = new PluginKey<HLState>('commentHighlights');

function build(doc: PMNode, quotes: { id: string; quote: string }[], active: string | null) {
  const decos: Decoration[] = [];
  if (!quotes.length) return DecorationSet.empty;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // texto do bloco com mapeamento de offsets → posições
    let text = '';
    const map: number[] = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) map.push(pos + 1 + offset + i);
        text += child.text;
      } else {
        map.push(pos + 1 + offset);
        text += '\uFFFC';
      }
    });
    for (const q of quotes) {
      const needle = q.quote.trim();
      if (needle.length < 2) continue;
      let idx = text.indexOf(needle);
      while (idx >= 0) {
        const from = map[idx];
        const to = map[idx + needle.length - 1] + 1;
        decos.push(Decoration.inline(from, to, { class: `comment-highlight${q.id === active ? ' comment-highlight--active' : ''}`, 'data-comment-id': q.id }));
        idx = text.indexOf(needle, idx + needle.length);
      }
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}

export const CommentHighlights = Extension.create<{ onClick?: (id: string) => void }>({
  name: 'commentHighlights',
  addOptions: () => ({ onClick: undefined }),
  addProseMirrorPlugins() {
    const onClick = this.options.onClick;
    return [
      new Plugin<HLState>({
        key: commentHighlightKey,
        state: {
          init: (): HLState => ({ quotes: [], active: null, deco: DecorationSet.empty }),
          apply(tr, value: HLState, _old, newState): HLState {
            const meta = tr.getMeta(commentHighlightKey) as { quotes?: { id: string; quote: string }[]; active?: string | null } | undefined;
            if (meta || tr.docChanged) {
              const quotes = meta?.quotes ?? value.quotes;
              const active = meta && 'active' in meta ? meta.active ?? null : value.active;
              return { quotes, active, deco: build(newState.doc, quotes, active) };
            }
            return value;
          },
        },
        props: {
          decorations(state) { return commentHighlightKey.getState(state)?.deco ?? DecorationSet.empty; },
          handleClick(_view, _pos, event) {
            const el = (event.target as HTMLElement).closest('[data-comment-id]');
            if (el && onClick) { onClick(el.getAttribute('data-comment-id')!); return false; }
            return false;
          },
        },
      }),
    ];
  },
});
