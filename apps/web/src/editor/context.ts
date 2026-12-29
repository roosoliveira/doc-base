import { Extension } from '@tiptap/core';
import { reactive } from 'vue';
import type { ResolvedLinks } from '@/api';

/**
 * Contexto compartilhado com node views (via editor.storage.docbase): Empresa atual,
 * rótulos de links resolvidos, sugestões de alt text da IA e callbacks.
 * Não altera o schema.
 */
export interface DocbaseContext {
  tenant: string;
  documentId: string | null;
  links: ResolvedLinks;
  /** imageId → sugestão de alt text da IA */
  altSuggestions: Record<string, string>;
  /** imagens recém-enviadas aguardando sugestão */
  pendingAlt: Record<string, boolean>;
  onAltChange?: (imageId: string, alt: string) => void;
  docHref: (slug: string) => string;
}

export function createContext(init: Partial<DocbaseContext> & { tenant: string }): DocbaseContext {
  return reactive({
    documentId: null, links: {}, altSuggestions: {}, pendingAlt: {},
    docHref: (slug: string) => `/t/${init.tenant}/d/${slug}`,
    ...init,
  }) as DocbaseContext;
}

/**
 * O TipTap copia `options`/`storage` (spread/mergeDeep), o que quebraria a reatividade —
 * por isso guardamos uma função que devolve o objeto reativo.
 */
export const DocbaseContextExt = Extension.create<{ getContext: (() => DocbaseContext) | null }, { get: () => DocbaseContext }>({
  name: 'docbase',
  addOptions: () => ({ getContext: null }),
  addStorage() {
    return { get: this.options.getContext as () => DocbaseContext };
  },
});

export function ctxOf(editor: { storage: unknown }): DocbaseContext {
  return (editor.storage as unknown as { docbase: { get: () => DocbaseContext } }).docbase.get();
}
