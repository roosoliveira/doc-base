<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useEditor, EditorContent, type Editor } from '@tiptap/vue-3';
import { BubbleMenu } from '@tiptap/vue-3/menus';
import Placeholder from '@tiptap/extension-placeholder';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { AnyExtension } from '@tiptap/core';
import {
  Bold, Italic, Strikethrough, Code, Link2, MessageSquarePlus, Unlink, Check, Rows3, Columns3, Trash2, TableProperties, ArrowDownToLine, ArrowRightToLine, ImagePlus,
} from 'lucide-vue-next';
import { Tooltip } from '@/components/ui';
import { schemaExtensions } from '@/editor/extensions';
import { DocbaseContextExt, type DocbaseContext } from '@/editor/context';
import { SlashCommands } from '@/editor/slashCommands';
import { DocLinkSuggestion } from '@/editor/docLinkSuggestion';
import { CommentHighlights, commentHighlightKey } from '@/editor/commentHighlights';
import { ImageDropPaste, uploadImage } from '@/editor/imageUpload';
import { cn } from '@/lib/utils';

/**
 * Editor do DocBase (Notion/GitBook-like). Com `provider`, o conteúdo é colaborativo (Yjs/Hocuspocus);
 * sem ele, usa `content` e emite `update` para autosave.
 */
const props = defineProps<{
  content?: unknown; provider?: HocuspocusProvider | null; user: { name: string; color: string }; editable: boolean;
  context: DocbaseContext; quotes?: { id: string; quote: string }[]; activeComment?: string | null;
}>();
const emit = defineEmits<{ update: [json: unknown]; ready: [editor: Editor]; comment: [anchor: { quote: string; from: number; to: number }]; commentClick: [id: string] }>();
const { t } = useI18n();
const router = useRouter();
const fileInput = ref<HTMLInputElement | null>(null);

const extensions: AnyExtension[] = [
  ...schemaExtensions({ collaborative: !!props.provider }),
  DocbaseContextExt.configure({ getContext: () => props.context }),
  Placeholder.configure({
    placeholder: ({ node }) => (node.type.name === 'heading' ? t('editor.placeholderHeading') : t('editor.placeholder')),
    includeChildren: false,
  }),
  SlashCommands.configure({ onPickImage: () => fileInput.value?.click() }),
  DocLinkSuggestion,
  ImageDropPaste,
  CommentHighlights.configure({ onClick: (id: string) => emit('commentClick', id) }),
];
if (props.provider) {
  extensions.push(
    Collaboration.configure({ document: props.provider.document, field: 'default' }),
    CollaborationCaret.configure({ provider: props.provider, user: props.user }),
  );
}

const editor = useEditor({
  editable: props.editable,
  extensions,
  content: props.provider ? undefined : (props.content as any) ?? undefined,
  editorProps: { attributes: { class: 'doc-prose', spellcheck: 'true' } },
  onUpdate: ({ editor: e }) => emit('update', e.getJSON()),
  onCreate: ({ editor: e }) => emit('ready', e as Editor),
});

watch(() => props.editable, (v) => editor.value?.setEditable(v));
watch(() => [props.quotes, props.activeComment] as const, ([quotes, active]) => {
  const e = editor.value;
  if (!e) return;
  e.view.dispatch(e.state.tr.setMeta(commentHighlightKey, { quotes: quotes ?? [], active: active ?? null }));
}, { deep: true });
watch(editor, (e) => {
  if (e && props.quotes?.length) e.view.dispatch(e.state.tr.setMeta(commentHighlightKey, { quotes: props.quotes, active: props.activeComment ?? null }));
});

// ── menu de seleção ──
const linkMode = ref(false);
const linkUrl = ref('');
function openLink() {
  linkUrl.value = (editor.value?.getAttributes('link').href as string) ?? '';
  linkMode.value = true;
}
function applyLink() {
  const e = editor.value;
  if (!e) return;
  const url = linkUrl.value.trim();
  if (!url) e.chain().focus().extendMarkRange('link').unsetLink().run();
  else e.chain().focus().extendMarkRange('link').setLink({ href: /^(https?:|mailto:|\/|#)/.test(url) ? url : `https://${url}` }).run();
  linkMode.value = false;
}
function comment() {
  const e = editor.value;
  if (!e) return;
  const { from, to } = e.state.selection;
  const quote = e.state.doc.textBetween(from, to, ' ').trim();
  if (quote) emit('comment', { quote: quote.slice(0, 2000), from, to });
}
const shouldShowText = ({ editor: e, from, to }: { editor: Editor; from: number; to: number }) =>
  from !== to && !e.isActive('image') && !e.isActive('codeBlock') && !e.isActive('docLink');

function pickFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  if (editor.value) files.forEach((f) => uploadImage(editor.value!, f));
}
function onClick(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest('a[data-internal-link]') as HTMLAnchorElement | null;
  if (a && (e.metaKey || e.ctrlKey || !props.editable) && a.getAttribute('href')) {
    e.preventDefault();
    router.push(a.getAttribute('href')!);
  }
}
const btn = 'inline-flex size-8 items-center justify-center rounded-md text-foreground/80 transition hover:bg-accent hover:text-foreground data-[active=true]:bg-primary-soft data-[active=true]:text-primary [&_svg]:size-4';
defineExpose({ editor, pickImage: () => fileInput.value?.click() });
onBeforeUnmount(() => editor.value?.destroy());
</script>

<template>
  <div class="docbase-editor" :data-readonly="!editable" @click="onClick">
    <EditorContent :editor="editor" />
    <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple class="hidden" @change="pickFile" />

    <BubbleMenu v-if="editor && editable" :editor="editor" plugin-key="textMenu" :should-show="shouldShowText as any" :options="{ placement: 'top', offset: 8 }">
      <div class="flex items-center gap-0.5 rounded-xl border bg-popover p-1 shadow-xl animate-in-fade">
        <template v-if="!linkMode">
          <Tooltip :content="t('editor.bold')"><button type="button" :class="btn" :data-active="editor.isActive('bold')" :aria-label="t('editor.bold')" @click="editor.chain().focus().toggleBold().run()"><Bold /></button></Tooltip>
          <Tooltip :content="t('editor.italic')"><button type="button" :class="btn" :data-active="editor.isActive('italic')" :aria-label="t('editor.italic')" @click="editor.chain().focus().toggleItalic().run()"><Italic /></button></Tooltip>
          <Tooltip :content="t('editor.strike')"><button type="button" :class="btn" :data-active="editor.isActive('strike')" :aria-label="t('editor.strike')" @click="editor.chain().focus().toggleStrike().run()"><Strikethrough /></button></Tooltip>
          <Tooltip :content="t('editor.code')"><button type="button" :class="btn" :data-active="editor.isActive('code')" :aria-label="t('editor.code')" @click="editor.chain().focus().toggleCode().run()"><Code /></button></Tooltip>
          <Tooltip :content="t('editor.link')"><button type="button" :class="btn" :data-active="editor.isActive('link')" :aria-label="t('editor.link')" @click="openLink"><Link2 /></button></Tooltip>
          <span class="mx-1 h-5 w-px bg-border" />
          <button type="button" :class="cn(btn, 'w-auto gap-1.5 px-2 text-xs font-medium')" @click="comment"><MessageSquarePlus />{{ t('editor.comment') }}</button>
        </template>
        <form v-else class="flex items-center gap-1 px-1" @submit.prevent="applyLink">
          <input v-model="linkUrl" autofocus :placeholder="t('editor.linkPlaceholder')" class="h-8 w-64 rounded-md bg-transparent px-2 text-sm outline-none" @keydown.esc.prevent="linkMode = false" />
          <button type="submit" :class="btn" :aria-label="t('common.apply')"><Check /></button>
          <button type="button" :class="btn" :aria-label="t('editor.unlink')" @click="linkUrl = ''; applyLink()"><Unlink /></button>
        </form>
      </div>
    </BubbleMenu>

    <BubbleMenu
      v-if="editor && editable" :editor="editor" plugin-key="tableMenu"
      :should-show="(({ editor: e }: { editor: Editor }) => e.isActive('table')) as any"
      :options="{ placement: 'top-start', offset: 10 }"
    >
      <div class="flex items-center gap-0.5 rounded-xl border bg-popover p-1 text-xs shadow-xl">
        <Tooltip :content="t('editor.table.addRow')"><button type="button" :class="btn" :aria-label="t('editor.table.addRow')" @click="editor.chain().focus().addRowAfter().run()"><ArrowDownToLine /></button></Tooltip>
        <Tooltip :content="t('editor.table.addCol')"><button type="button" :class="btn" :aria-label="t('editor.table.addCol')" @click="editor.chain().focus().addColumnAfter().run()"><ArrowRightToLine /></button></Tooltip>
        <Tooltip :content="t('editor.table.delRow')"><button type="button" :class="btn" :aria-label="t('editor.table.delRow')" @click="editor.chain().focus().deleteRow().run()"><Rows3 /></button></Tooltip>
        <Tooltip :content="t('editor.table.delCol')"><button type="button" :class="btn" :aria-label="t('editor.table.delCol')" @click="editor.chain().focus().deleteColumn().run()"><Columns3 /></button></Tooltip>
        <Tooltip :content="t('editor.table.header')"><button type="button" :class="btn" :aria-label="t('editor.table.header')" @click="editor.chain().focus().toggleHeaderRow().run()"><TableProperties /></button></Tooltip>
        <span class="mx-1 h-5 w-px bg-border" />
        <Tooltip :content="t('editor.table.delete')"><button type="button" :class="cn(btn, 'text-destructive hover:text-destructive')" :aria-label="t('editor.table.delete')" @click="editor.chain().focus().deleteTable().run()"><Trash2 /></button></Tooltip>
      </div>
    </BubbleMenu>

    <button
      v-if="editor && editable && editor.isEmpty" type="button"
      class="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
      @click="fileInput?.click()"
    ><ImagePlus class="size-3.5" />{{ t('editor.addImage') }}</button>
  </div>
</template>
