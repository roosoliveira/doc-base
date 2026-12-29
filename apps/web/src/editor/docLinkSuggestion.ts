import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { FileText, UserRound } from 'lucide-vue-next';
import { documentsApi, tenantApi, type Member } from '@/api';
import { i18n } from '@/i18n';
import { listRenderer } from './suggestionRender';
import { ctxOf } from './context';
import type { SuggestionItem } from './SuggestionList.vue';

interface DocItem extends SuggestionItem { kind: 'doc'; slug: string }
interface PersonItem extends SuggestionItem { kind: 'user'; userId: string; name: string }
type Item = DocItem | PersonItem;

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Membros da Empresa (mesmo endpoint das @menções em comentários), em cache por 2 min */
const membersCache = new Map<string, { at: number; p: Promise<Member[]> }>();
function members(tenant: string): Promise<Member[]> {
  const hit = membersCache.get(tenant);
  if (hit && Date.now() - hit.at < 120_000) return hit.p;
  const p = tenantApi(tenant).members().catch(() => { membersCache.delete(tenant); return [] as Member[]; });
  membersCache.set(tenant, { at: Date.now(), p });
  return p;
}

async function findDocs(editor: any, q: string): Promise<DocItem[]> {
  if (q.length < 1) return [];
  const ctx = ctxOf(editor);
  try {
    const rows = await documentsApi(ctx.tenant).find(q);
    return rows.filter((r) => r.id !== ctx.documentId).slice(0, 8).map((r) => ({ kind: 'doc', id: r.id, title: r.title, description: r.spaceName, icon: FileText, slug: r.slug }));
  } catch { return []; }
}

async function findPeople(editor: any, q: string): Promise<PersonItem[]> {
  const n = norm(q);
  const list = await members(ctxOf(editor).tenant);
  return list
    .filter((m) => !n || norm(m.name).includes(n) || norm(m.email).includes(n))
    .slice(0, 6)
    .map((m) => ({ kind: 'user', id: `user:${m.userId}`, userId: m.userId, name: m.name, title: m.name, description: m.email, icon: UserRound }));
}

/**
 * `[[` → só documentos (insere docLink, D24).
 * `@`  → lista combinada: "Pessoas" (insere userMention) e "Documentos" (insere docLink).
 */
function suggestion(editor: any, char: string, key: string, withPeople: boolean) {
  return Suggestion<Item, Item>({
    editor,
    pluginKey: new PluginKey(key),
    char,
    allowSpaces: true,
    allowedPrefixes: withPeople ? [' ', '(', '\u00a0'] : null,
    debounce: 150,
    items: async ({ query }) => {
      const q = query.replace(/\]+$/, '').trim();
      const t = i18n.global.t;
      if (!withPeople) return findDocs(editor, q);
      const [people, docs] = await Promise.all([findPeople(editor, q), findDocs(editor, q)]);
      return [
        ...people.map((p) => ({ ...p, group: t('editor.mention.people') })),
        ...docs.map((d) => ({ ...d, group: t('editor.mention.documents') })),
      ];
    },
    allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
    command: ({ editor: e, range, props }) => {
      if (props.kind === 'user') {
        e.chain().focus().deleteRange(range).insertContent([{ type: 'userMention', attrs: { userId: props.userId, label: props.name } }, { type: 'text', text: ' ' }]).run();
        return;
      }
      const ctx = ctxOf(e);
      ctx.links = { ...ctx.links, [props.id]: { restricted: false, title: props.title, slug: props.slug } };
      e.chain().focus().deleteRange(range).insertContent([{ type: 'docLink', attrs: { documentId: props.id, label: props.title } }, { type: 'text', text: ' ' }]).run();
    },
    render: listRenderer(() => ({ emptyText: i18n.global.t(withPeople ? 'editor.mention.empty' : 'editor.docLink.empty') })),
  });
}

export const DocLinkSuggestion = Extension.create({
  name: 'docLinkSuggestion',
  addProseMirrorPlugins() {
    return [suggestion(this.editor, '[[', 'docLinkBrackets', false), suggestion(this.editor, '@', 'docLinkAt', true)];
  },
});
