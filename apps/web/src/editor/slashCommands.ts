import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import {
  Heading1, Heading2, Heading3, List, ListOrdered, ListTodo, Quote, Info, TriangleAlert, OctagonAlert, CircleCheck, Lightbulb, Code2, Table, ImagePlus, Minus, Link2, Pilcrow, AtSign,
} from 'lucide-vue-next';
import { i18n } from '@/i18n';
import { listRenderer } from './suggestionRender';
import type { SuggestionItem } from './SuggestionList.vue';

type Run = (editor: Editor, range: Range) => void;
interface SlashItem extends SuggestionItem { keywords: string; run: Run }

export function slashItems(opts: { onPickImage: () => void }): SlashItem[] {
  const t = i18n.global.t;
  const g = { basic: t('editor.slash.basic'), callouts: t('editor.slash.callouts'), media: t('editor.slash.media') };
  const callout = (variant: string): Run => (e, r) =>
    e.chain().focus().deleteRange(r).insertContent({ type: 'callout', attrs: { variant }, content: [{ type: 'paragraph' }] }).run();
  return [
    { id: 'p', title: t('editor.slash.text'), description: t('editor.slash.textDesc'), icon: Pilcrow, group: g.basic, keywords: 'texto paragrafo text paragraph', run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
    { id: 'h1', title: t('editor.slash.h1'), description: t('editor.slash.h1Desc'), icon: Heading1, group: g.basic, keywords: 'titulo heading h1', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
    { id: 'h2', title: t('editor.slash.h2'), description: t('editor.slash.h2Desc'), icon: Heading2, group: g.basic, keywords: 'titulo heading h2 subtitulo', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
    { id: 'h3', title: t('editor.slash.h3'), description: t('editor.slash.h3Desc'), icon: Heading3, group: g.basic, keywords: 'titulo heading h3', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
    { id: 'ul', title: t('editor.slash.bullet'), description: t('editor.slash.bulletDesc'), icon: List, group: g.basic, keywords: 'lista bullet marcadores ul', run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
    { id: 'ol', title: t('editor.slash.ordered'), description: t('editor.slash.orderedDesc'), icon: ListOrdered, group: g.basic, keywords: 'lista numerada ordered ol', run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
    { id: 'task', title: t('editor.slash.task'), description: t('editor.slash.taskDesc'), icon: ListTodo, group: g.basic, keywords: 'tarefas checklist todo task', run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
    { id: 'quote', title: t('editor.slash.quote'), description: t('editor.slash.quoteDesc'), icon: Quote, group: g.basic, keywords: 'citacao quote blockquote', run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
    { id: 'code', title: t('editor.slash.code'), description: t('editor.slash.codeDesc'), icon: Code2, group: g.basic, keywords: 'codigo code bloco', run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
    { id: 'hr', title: t('editor.slash.divider'), description: t('editor.slash.dividerDesc'), icon: Minus, group: g.basic, keywords: 'divisor separador linha hr divider', run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
    { id: 'c-info', title: t('editor.callout.info'), description: t('editor.slash.calloutDesc'), icon: Info, group: g.callouts, keywords: 'callout info informacao nota', run: callout('info') },
    { id: 'c-warning', title: t('editor.callout.warning'), description: t('editor.slash.calloutDesc'), icon: TriangleAlert, group: g.callouts, keywords: 'callout atencao aviso warning', run: callout('warning') },
    { id: 'c-danger', title: t('editor.callout.danger'), description: t('editor.slash.calloutDesc'), icon: OctagonAlert, group: g.callouts, keywords: 'callout perigo danger erro', run: callout('danger') },
    { id: 'c-success', title: t('editor.callout.success'), description: t('editor.slash.calloutDesc'), icon: CircleCheck, group: g.callouts, keywords: 'callout sucesso success ok', run: callout('success') },
    { id: 'c-tip', title: t('editor.callout.tip'), description: t('editor.slash.calloutDesc'), icon: Lightbulb, group: g.callouts, keywords: 'callout dica tip', run: callout('tip') },
    { id: 'table', title: t('editor.slash.table'), description: t('editor.slash.tableDesc'), icon: Table, group: g.media, keywords: 'tabela table grade', run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: 'image', title: t('editor.slash.image'), description: t('editor.slash.imageDesc'), icon: ImagePlus, group: g.media, keywords: 'imagem image foto picture upload', run: (e, r) => { e.chain().focus().deleteRange(r).run(); opts.onPickImage(); } },
    { id: 'doclink', title: t('editor.slash.docLink'), description: t('editor.slash.docLinkDesc'), icon: Link2, group: g.media, keywords: 'link documento referencia doc', run: (e, r) => e.chain().focus().deleteRange(r).insertContent('[[').run() },
    { id: 'mention', title: t('editor.slash.mention'), description: t('editor.slash.mentionDesc'), icon: AtSign, group: g.media, keywords: 'mencionar mencao pessoa usuario mention user people', run: (e, r) => e.chain().focus().deleteRange(r).insertContent('@').run() },
  ];
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const SlashCommands = Extension.create<{ onPickImage: () => void }>({
  name: 'slashCommands',
  addOptions: () => ({ onPickImage: () => {} }),
  addProseMirrorPlugins() {
    const all = () => slashItems({ onPickImage: () => this.options.onPickImage() });
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey('slashCommands'),
        char: '/',
        allowSpaces: false,
        items: ({ query }) => {
          const q = norm(query);
          return all().filter((i) => !q || norm(`${i.title} ${i.keywords}`).includes(q)).slice(0, 20);
        },
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.parent.type.name !== 'codeBlock';
        },
        command: ({ editor, range, props }) => props.run(editor, range),
        render: listRenderer(() => ({ emptyText: i18n.global.t('editor.slash.empty') })),
      }),
    ];
  },
});
