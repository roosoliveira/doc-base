<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useEditor, EditorContent } from '@tiptap/vue-3';
import type { PMNode } from '@docbase/shared';
import { readerExtensions, collectDocLinkIds, type TocItem } from '@/editor/extensions';
import { createContext } from '@/editor/context';
import { documentsApi } from '@/api';
import { headingId, cn } from '@/lib/utils';

/**
 * Renderização somente leitura do conteúdo (mesmo schema do editor). Resolve links entre
 * documentos ("documento restrito" quando invisível) e emite os headings para o índice.
 */
const props = defineProps<{ content: PMNode | null | undefined; tenant: string; class?: string }>();
const emit = defineEmits<{ toc: [items: TocItem[]] }>();
const router = useRouter();
const root = ref<HTMLElement | null>(null);

const context = createContext({ tenant: props.tenant });
const editor = useEditor({
  editable: false,
  content: props.content ?? { type: 'doc', content: [] },
  extensions: readerExtensions(context),
  editorProps: { attributes: { class: 'doc-prose', 'aria-readonly': 'true' } },
});

async function resolveLinks(json: unknown) {
  const ids = collectDocLinkIds(json);
  if (!ids.length) return;
  try {
    context.links = await documentsApi(props.tenant).resolveLinks(ids);
  } catch { /* mantém rótulos originais */ }
}

function buildToc() {
  const el = root.value;
  if (!el) return;
  const used = new Map<string, number>();
  const items: TocItem[] = [];
  el.querySelectorAll<HTMLElement>('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3').forEach((h) => {
    const text = h.textContent?.trim() ?? '';
    if (!text) return;
    let id = headingId(text);
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n + 1}`;
    h.id = id;
    items.push({ id, text, level: Number(h.tagName[1]) });
  });
  emit('toc', items);
}

watch(() => props.content, async (c) => {
  if (!editor.value) return;
  editor.value.commands.setContent(c ?? { type: 'doc', content: [] }, { emitUpdate: false });
  await nextTick();
  buildToc();
  resolveLinks(c);
});
watch(editor, async (e) => {
  if (!e) return;
  await nextTick();
  buildToc();
  resolveLinks(props.content);
}, { immediate: true });

function onClick(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest('a[data-internal-link]') as HTMLAnchorElement | null;
  if (a && a.getAttribute('href') && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    router.push(a.getAttribute('href')!);
  }
}
onBeforeUnmount(() => editor.value?.destroy());
</script>

<template>
  <div ref="root" :class="cn('docbase-reader', props.class)" @click="onClick">
    <EditorContent :editor="editor" />
  </div>
</template>
