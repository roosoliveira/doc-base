<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { MessageSquare, CheckCircle2, RotateCcw, Trash2, Reply, Quote, X, MessageSquareText } from 'lucide-vue-next';
import { Button, Avatar, Badge, Switch, Skeleton, EmptyState, confirm } from '@/components/ui';
import MentionTextarea from '@/components/doc/MentionTextarea.vue';
import { useApis, qk } from '@/composables/useTenant';
import { useSessionStore } from '@/stores/session';
import { relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import type { Comment } from '@/api';

/**
 * Comentários do Rascunho/Revisão: inline (ancorados num trecho `{quote, from, to}`) e gerais, com threads,
 * resolução e @menções; inclui as Sugestões de leitores sobre a versão publicada.
 */
const props = defineProps<{ documentId: string; language?: string; pendingAnchor?: { quote: string; from: number; to: number } | null; active?: string | null; readonly?: boolean }>();
const emit = defineEmits<{ 'update:pendingAnchor': [v: null]; 'update:active': [id: string | null]; quotes: [q: { id: string; quote: string }[]] }>();
const { t } = useI18n();
const apis = useApis();
const session = useSessionStore();
const showResolved = ref(false);

const q = useQuery({
  queryKey: computed(() => [...qk.comments(apis.slug.value, props.documentId, props.language), showResolved.value]),
  queryFn: () => apis.docs().comments(props.documentId, props.language, showResolved.value),
  refetchInterval: 30_000,
});
const threads = computed(() => {
  const all = q.data.value ?? [];
  return all.filter((c) => !c.parentId).map((c) => ({ ...c, replies: all.filter((r) => r.parentId === c.id) }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
});
watch(threads, (ts) => emit('quotes', ts.filter((c) => c.kind === 'inline' && c.anchor?.quote && !c.resolvedAt).map((c) => ({ id: c.id, quote: c.anchor!.quote }))), { immediate: true });

const body = ref('');
const replyTo = ref<string | null>(null);
const replyBody = ref('');
const sending = ref(false);
const composer = ref<InstanceType<typeof MentionTextarea> | null>(null);
watch(() => props.pendingAnchor, async (a) => { if (a) { await nextTick(); setTimeout(() => composer.value?.focus(), 60); } }, { immediate: true });

async function send() {
  if (!body.value.trim()) return;
  sending.value = true;
  try {
    const anchor = props.pendingAnchor;
    await apis.docs().addComment(props.documentId, { kind: anchor ? 'inline' : 'general', body: body.value.trim(), anchor: anchor ?? null, language: props.language });
    body.value = '';
    emit('update:pendingAnchor', null);
    q.refetch();
  } catch (e) { toast.error(e); } finally { sending.value = false; }
}
async function reply(parent: Comment) {
  if (!replyBody.value.trim()) return;
  sending.value = true;
  try {
    await apis.docs().addComment(props.documentId, { kind: parent.kind, body: replyBody.value.trim(), parentId: parent.id, language: props.language });
    replyBody.value = '';
    replyTo.value = null;
    q.refetch();
  } catch (e) { toast.error(e); } finally { sending.value = false; }
}
async function resolve(c: Comment, resolved: boolean) {
  try { await apis.docs().resolveComment(props.documentId, c.id, resolved); q.refetch(); } catch (e) { toast.error(e); }
}
async function remove(c: Comment) {
  if (!(await confirm({ title: t('comments.deleteTitle'), description: t('comments.deleteDesc'), destructive: true, confirmText: t('common.delete') }))) return;
  try { await apis.docs().deleteComment(props.documentId, c.id); q.refetch(); } catch (e) { toast.error(e); }
}
function focusThread(c: Comment) {
  if (c.kind !== 'inline') return;
  emit('update:active', props.active === c.id ? null : c.id);
  setTimeout(() => document.querySelector(`.ProseMirror [data-comment-id="${c.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30);
}
watch(() => props.active, (id) => { if (id) document.getElementById(`thread-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });

/** corpo com menções destacadas (HTML seguro) */
function renderBody(s: string) {
  const esc = s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  return esc.replace(/@\[([^\]]+)\]\(user:[^)]+\)/g, '<span class="rounded bg-primary-soft px-1 font-medium text-primary">@$1</span>');
}
const canDelete = (c: Comment) => c.authorId === session.user?.id || session.isAdmin;
const KIND_BADGE = { inline: 'secondary', general: 'outline', suggestion: 'info' } as const;
</script>

<template>
  <div class="grid gap-4">
    <!-- novo comentário -->
    <div v-if="!readonly || pendingAnchor" class="grid gap-2 rounded-xl border bg-card p-3">
      <div v-if="pendingAnchor" class="flex items-start gap-2 rounded-md border-l-2 border-amber-500 bg-amber-500/5 px-2 py-1.5 text-xs italic text-muted-foreground">
        <Quote class="mt-0.5 size-3 shrink-0" /><span class="line-clamp-3 flex-1">{{ pendingAnchor.quote }}</span>
        <button type="button" class="not-italic" :aria-label="t('common.cancel')" @click="emit('update:pendingAnchor', null)"><X class="size-3.5" /></button>
      </div>
      <MentionTextarea ref="composer" v-model="body" :rows="2" :placeholder="pendingAnchor ? t('comments.inlinePlaceholder') : t('comments.placeholder')" @submit="send" />
      <div class="flex justify-end"><Button size="xs" :loading="sending" :disabled="!body.trim()" @click="send">{{ t('comments.send') }}</Button></div>
    </div>

    <label class="flex items-center justify-between text-xs text-muted-foreground">
      <span>{{ t('comments.showResolved') }}</span><Switch v-model="showResolved" />
    </label>

    <div v-if="q.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 3" :key="i" class="h-20 rounded-xl" /></div>
    <EmptyState v-else-if="!threads.length" compact :icon="MessageSquare" :title="t('comments.empty')" :description="t('comments.emptyDesc')" />
    <ul v-else class="grid gap-3">
      <li
        v-for="c in threads" :id="`thread-${c.id}`" :key="c.id"
        :class="cn('rounded-xl border bg-card p-3 text-sm transition', active === c.id && 'border-amber-500/60 ring-2 ring-amber-500/20', c.resolvedAt && 'opacity-60')"
      >
        <button v-if="c.anchor?.quote" type="button" class="mb-2 flex w-full items-start gap-1.5 rounded-md border-l-2 border-amber-500 bg-amber-500/5 px-2 py-1 text-left text-xs italic text-muted-foreground hover:bg-amber-500/10" @click="focusThread(c)">
          <Quote class="mt-0.5 size-3 shrink-0" /><span class="line-clamp-2">{{ c.anchor.quote }}</span>
        </button>
        <div class="flex items-start gap-2">
          <Avatar :name="c.authorName" size="xs" class="mt-0.5" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-1.5 text-xs"><b class="font-medium text-foreground">{{ c.authorName }}</b><span class="text-muted-foreground">{{ relativeTime(c.createdAt) }}</span>
              <Badge :variant="KIND_BADGE[c.kind]" size="sm"><MessageSquareText v-if="c.kind === 'suggestion'" />{{ t(`comments.kind.${c.kind}`) }}</Badge>
            </p>
            <p class="mt-1 whitespace-pre-line break-words" v-html="renderBody(c.body)" />
          </div>
        </div>
        <ul v-if="c.replies.length" class="mt-3 grid gap-2.5 border-l pl-3">
          <li v-for="r in c.replies" :key="r.id" class="flex items-start gap-2">
            <Avatar :name="r.authorName" size="xs" class="mt-0.5" />
            <div class="min-w-0 flex-1">
              <p class="text-xs"><b class="font-medium">{{ r.authorName }}</b> <span class="text-muted-foreground">{{ relativeTime(r.createdAt) }}</span></p>
              <p class="mt-0.5 whitespace-pre-line break-words" v-html="renderBody(r.body)" />
            </div>
            <button v-if="canDelete(r)" type="button" class="text-muted-foreground hover:text-destructive" :aria-label="t('common.delete')" @click="remove(r)"><Trash2 class="size-3.5" /></button>
          </li>
        </ul>
        <div v-if="replyTo === c.id" class="mt-3 grid gap-2">
          <MentionTextarea v-model="replyBody" :rows="2" :placeholder="t('comments.replyPlaceholder')" autofocus @submit="reply(c)" />
          <div class="flex justify-end gap-1">
            <Button size="xs" variant="ghost" @click="replyTo = null">{{ t('common.cancel') }}</Button>
            <Button size="xs" :loading="sending" :disabled="!replyBody.trim()" @click="reply(c)">{{ t('comments.reply') }}</Button>
          </div>
        </div>
        <div v-else class="mt-2 flex items-center gap-1">
          <Button size="xs" variant="ghost" @click="replyTo = c.id; replyBody = ''"><Reply />{{ t('comments.reply') }}</Button>
          <Button v-if="!c.resolvedAt" size="xs" variant="ghost" @click="resolve(c, true)"><CheckCircle2 />{{ t('comments.resolve') }}</Button>
          <Button v-else size="xs" variant="ghost" @click="resolve(c, false)"><RotateCcw />{{ t('comments.reopen') }}</Button>
          <Button v-if="canDelete(c)" size="icon-xs" variant="ghost" class="ml-auto" :aria-label="t('common.delete')" @click="remove(c)"><Trash2 /></Button>
        </div>
      </li>
    </ul>
  </div>
</template>
