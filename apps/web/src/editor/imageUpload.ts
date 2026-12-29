import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { toast as sonner } from 'vue-sonner';
import { tenantApi, uploadToPresigned } from '@/api';
import { i18n } from '@/i18n';
import { toast } from '@/lib/toast';
import { sleep } from '@/lib/utils';
import { ctxOf } from './context';

const ALLOWED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX = 10 * 1024 * 1024;

/**
 * Upload de imagem (D23): POST /images/uploads → PUT no S3 (URL pré-assinada) → POST /images/:id/confirm
 * → insere o nó image {imageId, alt: ''} → consulta a sugestão de alt text da IA algumas vezes.
 */
export async function uploadImage(editor: Editor, file: File, pos?: number) {
  const t = i18n.global.t;
  const ctx = ctxOf(editor);
  if (!ALLOWED.includes(file.type)) { toast.warning(t('editor.image.badType')); return; }
  if (file.size > MAX) { toast.warning(t('editor.image.tooBig')); return; }
  const api = tenantApi(ctx.tenant);
  const tid = sonner.loading(t('editor.image.uploading', { name: file.name }));
  try {
    const up = await api.createImageUpload({ documentId: ctx.documentId, filename: file.name, contentType: file.type, size: file.size });
    await uploadToPresigned(up.uploadUrl, file, up.headers ?? { 'content-type': file.type });
    const img = await api.confirmImage(up.id);
    sonner.dismiss(tid);
    const node = { type: 'image', attrs: { imageId: img.id, alt: img.altText ?? '', src: null } };
    const chain = editor.chain().focus();
    (pos != null ? chain.insertContentAt(pos, node) : chain.insertContent(node)).run();
    pollAlt(editor, img.id, file.name);
  } catch (e) {
    sonner.dismiss(tid);
    toast.error(e);
  }
}

async function pollAlt(editor: Editor, id: string, filename: string) {
  const ctx = ctxOf(editor);
  ctx.pendingAlt = { ...ctx.pendingAlt, [id]: true };
  try {
    for (let i = 0; i < 8; i++) {
      await sleep(i < 2 ? 1200 : 2000);
      if (editor.isDestroyed) return;
      try {
        const info = await tenantApi(ctx.tenant).image(id);
        if (info.altSuggested && info.altSuggested !== filename) {
          ctx.altSuggestions = { ...ctx.altSuggestions, [id]: info.altSuggested };
          return;
        }
      } catch { /* tenta de novo */ }
    }
  } finally {
    const { [id]: _omit, ...rest } = ctx.pendingAlt;
    ctx.pendingAlt = rest;
  }
}

/** Colar/arrastar imagens no editor */
export const ImageDropPaste = Extension.create({
  name: 'imageDropPaste',
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('imageDropPaste'),
        props: {
          handlePaste(_view, event) {
            const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
            if (!files.length || !editor.isEditable) return false;
            event.preventDefault();
            files.forEach((f) => uploadImage(editor, f));
            return true;
          },
          handleDrop(view, event) {
            const files = [...(event.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
            if (!files.length || !editor.isEditable) return false;
            event.preventDefault();
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            files.forEach((f) => uploadImage(editor, f, pos));
            return true;
          },
        },
      }),
    ];
  },
});
