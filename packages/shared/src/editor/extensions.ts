/**
 * Extensões TipTap compartilhadas entre o editor (web), o servidor (conversões)
 * e o Hocuspocus. Qualquer nó novo deve ser adicionado aqui para manter o schema único.
 * Somente @tiptap/core — node views Vue ficam no front, estendendo estes nós.
 */
import { Node, mergeAttributes, type AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';

/** Imagem do DocBase: guarda o id; o src é resolvido para /api/t/:tenant/images/:id */
export const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      imageId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-image-id'),
        renderHTML: (attrs) => (attrs.imageId ? { 'data-image-id': attrs.imageId } : {}),
      },
    };
  },
});

export const CALLOUT_VARIANTS = ['info', 'warning', 'danger', 'success', 'tip'] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      variant: {
        default: 'info',
        parseHTML: (el) => el.getAttribute('data-variant') ?? 'info',
        renderHTML: (a) => ({ 'data-variant': a.variant }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'callout' }), 0];
  },
});

/** Link para outro Documento (gera backlinks). Inline, atômico. */
export const DocLink = Node.create({
  name: 'docLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      documentId: { default: null, parseHTML: (el) => el.getAttribute('data-document-id'), renderHTML: (a) => ({ 'data-document-id': a.documentId }) },
      label: { default: '', parseHTML: (el) => el.textContent ?? '', renderHTML: () => ({}) },
    };
  },
  parseHTML: () => [{ tag: 'a[data-doc-link]' }],
  renderHTML({ node, HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { 'data-doc-link': '', href: `docbase://document/${node.attrs.documentId}` }), node.attrs.label || 'documento'];
  },
  renderText: ({ node }) => node.attrs.label || 'documento',
});

/**
 * @menção de usuário no conteúdo. Inline, atômico; guarda o id do Usuário e o nome no momento da menção.
 * Markdown: `[@Nome](docbase://user/<id>)` (legível para a IA e reversível — ver markdown.ts / convert.ts).
 */
export const UserMention = Node.create({
  name: 'userMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      userId: { default: null, parseHTML: (el) => el.getAttribute('data-user-id'), renderHTML: (a) => ({ 'data-user-id': a.userId }) },
      label: { default: '', parseHTML: (el) => (el.textContent ?? '').replace(/^@/, ''), renderHTML: () => ({}) },
    };
  },
  parseHTML: () => [{ tag: 'span[data-user-mention]' }],
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-user-mention': '' }), `@${node.attrs.label}`];
  },
  renderText: ({ node }) => `@${node.attrs.label}`,
});

export interface ExtensionOptions {
  /** Desativa o histórico (undo) do StarterKit quando o Yjs controla o documento */
  collaborative?: boolean;
}

export function docbaseExtensions(opts: ExtensionOptions = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      link: { openOnClick: false, autolink: true },
      ...(opts.collaborative ? { undoRedo: false } : {}),
    }),
    DocImage.configure({ inline: false, allowBase64: false }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Callout,
    DocLink,
    UserMention,
  ];
}

export type PMNode = {
  type: string;
  attrs?: Record<string, any>;
  content?: PMNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, any> }[];
};

export const emptyDoc = (): PMNode => ({ type: 'doc', content: [{ type: 'paragraph' }] });
