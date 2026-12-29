/**
 * Extensões do editor no front: o schema vem SEMPRE de `docbaseExtensions()` (@docbase/shared/editor);
 * aqui só trocamos node views (Vue) e somamos extensões sem schema (placeholder, menus, colaboração).
 */
import type { AnyExtension } from '@tiptap/core';
import { VueNodeViewRenderer } from '@tiptap/vue-3';
import { docbaseExtensions } from '@docbase/shared/editor';
import ImageView from './nodeviews/ImageView.vue';
import DocLinkView from './nodeviews/DocLinkView.vue';
import CalloutView from './nodeviews/CalloutView.vue';
import { DocbaseContextExt, type DocbaseContext } from './context';

const VIEWS: Record<string, unknown> = {
  image: ImageView,
  docLink: DocLinkView,
  callout: CalloutView,
};

/** Extensões compartilhadas com node views Vue (mesmo schema) */
export function schemaExtensions(opts: { collaborative?: boolean } = {}): AnyExtension[] {
  return docbaseExtensions({ collaborative: opts.collaborative }).map((ext) => {
    const view = VIEWS[ext.name];
    if (!view) return ext;
    // `extend` preserva nome, atributos e parse/render (schema idêntico)
    return (ext as any).extend({ addNodeView: () => VueNodeViewRenderer(view as any) }) as AnyExtension;
  });
}

export function readerExtensions(context: DocbaseContext): AnyExtension[] {
  return [...schemaExtensions(), DocbaseContextExt.configure({ getContext: () => context })];
}

/** Coleta ids de documentos referenciados por nós docLink */
export function collectDocLinkIds(json: any): string[] {
  const ids = new Set<string>();
  const walk = (n: any) => {
    if (!n) return;
    if (n.type === 'docLink' && n.attrs?.documentId) ids.add(n.attrs.documentId);
    (n.content ?? []).forEach(walk);
  };
  walk(json);
  return [...ids];
}

/** Imagens sem texto alternativo (bloqueiam a submissão — D23) */
export function imagesWithoutAlt(json: any): number {
  let n = 0;
  const walk = (x: any) => {
    if (!x) return;
    if (x.type === 'image' && !String(x.attrs?.alt ?? '').trim()) n++;
    (x.content ?? []).forEach(walk);
  };
  walk(json);
  return n;
}

export interface TocItem { id: string; text: string; level: number }
