<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { HocuspocusProvider } from '@hocuspocus/provider';
import type { Editor } from '@tiptap/vue-3';
import {
  Send, Eye, Trash2, Undo2, PanelRightClose, PanelRightOpen, Check, CloudOff, Loader2, Radio, Lock, CircleAlert, Settings2, MessageSquare, GitPullRequestArrow, Sparkles,
} from 'lucide-vue-next';
import { Button, Badge, Skeleton, Tooltip, Tabs, TabsList, TabsTrigger, TabsContent, EmptyState, confirm } from '@/components/ui';
import DocEditor from '@/components/editor/DocEditor.vue';
import PresenceAvatars from '@/components/editor/PresenceAvatars.vue';
import SubmitDialog from '@/components/editor/SubmitDialog.vue';
import PropertiesPanel from '@/components/editor/PropertiesPanel.vue';
import CommentsPanel from '@/components/editor/CommentsPanel.vue';
import ReviewPanel from '@/components/editor/ReviewPanel.vue';
import Breadcrumbs from '@/components/doc/Breadcrumbs.vue';
import EditorLanguageMenu from '@/components/editor/EditorLanguageMenu.vue';
import { useCurrentDocument, useInvalidateDoc } from '@/composables/useDocument';
import { useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useSessionStore } from '@/stores/session';
import { useUiStore } from '@/stores/ui';
import { createContext } from '@/editor/context';
import { imagesWithoutAlt } from '@/editor/extensions';
import { colorFor, debounce, sleep, cn } from '@/lib/utils';
import { relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Version, DocMetadata } from '@/api';

const { t } = useI18n();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const session = useSessionStore();
const ui = useUiStore();
const invalidate = useInvalidateDoc();
const { query, doc, lang } = useCurrentDocument();

type Mode = 'loading' | 'collab' | 'autosave' | 'readonly' | 'error';
const mode = ref<Mode>('loading');
const loadError = ref<string | null>(null);
const draft = ref<Version | null>(null);
const title = ref('');
const metadata = ref<DocMetadata>({});
const provider = shallowRef<HocuspocusProvider | null>(null);
const editorRef = shallowRef<Editor | null>(null);
const editorKey = ref(0);
const connStatus = ref<'connected' | 'connecting' | 'disconnected'>('connecting');
const peers = ref<{ clientId: number; name: string; color: string }[]>([]);
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle');
const lastSaved = ref<Date | null>(null);
const panelOpen = ref(window.innerWidth >= 1280);
const panelTab = ref<'properties' | 'comments' | 'review'>('properties');
const pendingAnchor = ref<{ quote: string; from: number; to: number } | null>(null);
const activeComment = ref<string | null>(null);
const quotes = ref<{ id: string; quote: string }[]>([]);
const submitOpen = ref(false);
const busy = ref<string | null>(null);
const me = computed(() => ({ name: session.user?.name ?? '?', color: colorFor(session.user?.id ?? 'x') }));
const context = createContext({ tenant: apis.slug.value });
context.onAltChange = (id, alt) => { apis.tenant().setImageAlt(id, alt).catch(() => {}); };
const titleEl = ref<HTMLTextAreaElement | null>(null);
watch([title, titleEl, () => panelOpen.value], async () => {
  await nextTick();
  if (titleEl.value) { titleEl.value.style.height = 'auto'; titleEl.value.style.height = `${titleEl.value.scrollHeight}px`; }
});

const language = computed(() => draft.value?.language ?? doc.value?.language);
const readonly = computed(() => mode.value === 'readonly');
const review = useQuery({
  queryKey: computed(() => qk.review(apis.slug.value, doc.value?.id ?? '', language.value)),
  queryFn: () => apis.docs().review(doc.value!.id, language.value),
  enabled: computed(() => !!doc.value?.id && mode.value !== 'loading'),
});
const rejection = computed(() => {
  const r = review.data.value;
  if (!r || r.state !== 'draft') return null;
  return r.decisions.find((d) => d.decision === 'reject' && d.round === r.round) ?? null;
});

// ───────── inicialização ─────────
let initialized = false;
watch(doc, async (d) => {
  if (!d || initialized) return;
  initialized = true;
  ui.currentSpaceId = d.spaceId;
  if (!d.canEdit) {
    toast.warning(t('editor.noPermission'));
    router.replace(nav.doc(d.slug, lang.value));
    return;
  }
  await init();
}, { immediate: true });

// troca de idioma (?lang=) reaproveita o componente: salva o rascunho atual e reabre o editor no novo idioma
watch(lang, async (l, old) => {
  if (!initialized || l === old) return;
  provider.value?.destroy();
  provider.value = null;
  editorRef.value = null;
  draft.value = null;
  peers.value = [];
  saveState.value = 'idle';
  pendingAnchor.value = null;
  activeComment.value = null;
  editorKey.value++;
  await init();
  review.refetch();
});

async function init() {
  const d = doc.value ?? (await query.refetch()).data!;
  mode.value = 'loading';
  loadError.value = null;
  try {
    let v = await apis.docs().getDraft(d.id, lang.value ?? d.language);
    if (!v) v = await apis.docs().startDraft(d.id, lang.value ?? d.language);
    draft.value = v;
    title.value = v.title;
    metadata.value = structuredClone(v.metadata ?? {});
    context.documentId = d.id;
    loadAltSuggestions(d.id);
    if (v.state === 'in_review') { mode.value = 'readonly'; return; }
    mode.value = (await connectCollab(d.id, v.language)) ? 'collab' : 'autosave';
  } catch (e) {
    loadError.value = (e as Error).message;
    mode.value = 'error';
  }
}

/** Sugestões de alt text já geradas (ex.: imagens importadas), para aceitar com um clique */
async function loadAltSuggestions(documentId: string) {
  try {
    const list = await apis.tenant().documentImages(documentId);
    const found = Object.fromEntries(list.filter((i) => i.altSuggested).map((i) => [i.id, i.altSuggested!]));
    context.altSuggestions = { ...found, ...context.altSuggestions };
  } catch { /* sem sugestões: o alt pode ser escrito à mão */ }
}

async function connectCollab(docId: string, language: string): Promise<boolean> {
  try {
    const tok = await apis.docs().collabToken(docId, language);
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collab`;
    const p = new HocuspocusProvider({ url, name: tok.documentName, token: tok.token });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 7000);
      p.on('synced', () => { clearTimeout(timer); resolve(); });
      p.on('authenticationFailed', () => { clearTimeout(timer); reject(new Error('auth')); });
    });
    p.on('status', ({ status }: { status: 'connected' | 'connecting' | 'disconnected' }) => { connStatus.value = status; });
    connStatus.value = 'connected';
    const updatePeers = () => {
      const states = p.awareness?.getStates() ?? new Map();
      const out: typeof peers.value = [];
      states.forEach((s: any, id: number) => { if (id !== p.awareness?.clientID && s?.user?.name) out.push({ clientId: id, name: s.user.name, color: s.user.color }); });
      peers.value = out;
    };
    p.awareness?.on('change', updatePeers);
    updatePeers();
    provider.value = p;
    return true;
  } catch (e) {
    console.warn('[collab] indisponível, usando autosave', e);
    return false;
  }
}

function onEditorReady(e: Editor) {
  editorRef.value = e;
  // rede de segurança: documento Yjs vazio e sou o único conectado → semeia com o conteúdo do rascunho
  if (mode.value === 'collab' && e.isEmpty && draft.value?.contentMd?.trim() && peers.value.length === 0) {
    e.commands.setContent(draft.value.contentJson as any);
  }
}

// ───────── salvamento ─────────
const pending = { title: false, metadata: false, content: null as unknown };
async function flush() {
  if (!doc.value || !draft.value || readonly.value) return;
  const body: { title?: string; metadata?: DocMetadata; contentJson?: any } = {};
  if (pending.title && title.value.trim()) body.title = title.value.trim();
  if (pending.metadata) body.metadata = metadata.value;
  if (pending.content && mode.value === 'autosave') body.contentJson = pending.content;
  if (!Object.keys(body).length) return;
  pending.title = false; pending.metadata = false; pending.content = null;
  saveState.value = 'saving';
  try {
    await apis.docs().saveDraft(doc.value.id, draft.value.language, body);
    saveState.value = 'saved';
    lastSaved.value = new Date();
  } catch (e) {
    saveState.value = 'error';
    toast.error(e);
  }
}
const scheduleSave = debounce(flush, 900);
watch(title, (v, old) => { if (old !== undefined && draft.value && v !== draft.value.title) { pending.title = true; saveState.value = 'saving'; scheduleSave(); } });
watch(metadata, () => { if (mode.value === 'collab' || mode.value === 'autosave') { pending.metadata = true; saveState.value = 'saving'; scheduleSave(); } }, { deep: true });
function onContent(json: unknown) {
  if (mode.value !== 'autosave') return; // no modo colaborativo o servidor Hocuspocus persiste o conteúdo
  pending.content = json;
  saveState.value = 'saving';
  scheduleSave();
}
async function flushNow() { scheduleSave.flush(); await flush(); }
onBeforeRouteLeave(flushNow);
onBeforeRouteUpdate(async (to, from) => { if (to.query.lang !== from.query.lang) await flushNow(); });
window.addEventListener('beforeunload', flushOnUnload);
function flushOnUnload(e: BeforeUnloadEvent) { if (saveState.value === 'saving') { e.preventDefault(); } }
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', flushOnUnload);
  provider.value?.destroy();
});

// ───────── ações ─────────
const missingAlt = ref(0);
function openSubmit() {
  const json = editorRef.value?.getJSON();
  missingAlt.value = json ? imagesWithoutAlt(json) : 0;
  if (!title.value.trim()) { toast.warning(t('editor.titleRequired')); return; }
  submitOpen.value = true;
}
async function submit(note: string) {
  if (!doc.value || !draft.value) return;
  busy.value = 'submit';
  try {
    scheduleSave.flush();
    await flush();
    if (provider.value) {
      // garante que o servidor de colaboração recebeu as últimas alterações
      for (let i = 0; i < 20 && provider.value.hasUnsyncedChanges; i++) await sleep(150);
      await sleep(300);
    }
    await apis.docs().submit(doc.value.id, note, draft.value.language);
    toast.success(t('editor.submit.done'));
    invalidate(doc.value.id);
    submitOpen.value = false;
    router.push(nav.review(doc.value.slug, lang.value));
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
async function withdraw() {
  if (!doc.value || !draft.value) return;
  busy.value = 'withdraw';
  try {
    await apis.docs().withdraw(doc.value.id, draft.value.language);
    toast.success(t('editor.withdrawn'));
    invalidate(doc.value.id);
    provider.value?.destroy();
    provider.value = null;
    editorKey.value++;
    await init();
    review.refetch();
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
async function discard() {
  if (!doc.value || !draft.value) return;
  if (!(await confirm({ title: t('editor.discardTitle'), description: t('editor.discardDesc'), destructive: true, confirmText: t('editor.discard') }))) return;
  busy.value = 'discard';
  try {
    provider.value?.destroy();
    provider.value = null;
    await apis.docs().discardDraft(doc.value.id, draft.value.language);
    toast.success(t('editor.discarded'));
    invalidate(doc.value.id);
    router.push(nav.doc(doc.value.slug, lang.value));
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
function startComment(a: { quote: string; from: number; to: number }) {
  pendingAnchor.value = a;
  panelOpen.value = true;
  panelTab.value = 'comments';
}
function onCommentClick(id: string) {
  activeComment.value = id;
  panelOpen.value = true;
  panelTab.value = 'comments';
}
</script>

<template>
  <div class="flex min-h-[calc(100dvh-3.5rem)] flex-col">
    <!-- barra do editor -->
    <div class="sticky top-14 z-20 flex h-12 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md">
      <Breadcrumbs v-if="doc" :space="doc.space" :collection="doc.collection" :current="doc.title" :current-to="doc.published ? nav.doc(doc.slug, lang) : undefined" class="hidden min-w-0 shrink flex-nowrap! md:flex" />
      <EditorLanguageMenu
        v-if="doc && draft && language" :doc="doc" :language="language" :before-switch="flushNow"
        :snapshot="() => ({ title, content: (editorRef?.getJSON() as any) ?? draft?.contentJson ?? null })"
      />
      <div class="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground" aria-live="polite">
        <template v-if="mode === 'collab'">
          <Tooltip :content="connStatus === 'connected' ? t('editor.liveHint') : t('editor.reconnecting')">
            <span :class="cn('inline-flex items-center gap-1', connStatus === 'connected' ? 'text-emerald-600' : 'text-amber-600')"><Radio class="size-3.5" />{{ connStatus === 'connected' ? t('editor.live') : t('editor.reconnecting') }}</span>
          </Tooltip>
        </template>
        <template v-if="saveState === 'saving'"><Loader2 class="size-3.5 animate-spin" />{{ t('editor.saving') }}</template>
        <template v-else-if="saveState === 'saved' && mode !== 'collab'"><Check class="size-3.5 text-emerald-600" /><Tooltip :content="lastSaved ? relativeTime(lastSaved) : null"><span>{{ t('editor.saved') }}</span></Tooltip></template>
        <template v-else-if="saveState === 'error'"><CloudOff class="size-3.5 text-destructive" />{{ t('editor.saveError') }}</template>
        <template v-else-if="mode === 'autosave'"><Tooltip :content="t('editor.offlineHint')"><span class="inline-flex items-center gap-1"><CloudOff class="size-3.5" />{{ t('editor.autosaveMode') }}</span></Tooltip></template>
      </div>
      <div class="flex-1" />
      <PresenceAvatars :users="peers" />
      <template v-if="doc && draft">
        <Button v-if="doc.published" variant="ghost" size="sm" as-child class="hidden sm:inline-flex"><RouterLink :to="nav.doc(doc.slug, lang)"><Eye />{{ t('editor.viewPublished') }}</RouterLink></Button>
        <Button v-if="mode === 'readonly'" variant="outline" size="sm" :loading="busy === 'withdraw'" @click="withdraw"><Undo2 />{{ t('editor.withdraw') }}</Button>
        <template v-else-if="mode !== 'loading' && mode !== 'error'">
          <Tooltip v-if="doc.published" :content="t('editor.discard')"><Button variant="ghost" size="icon-sm" :loading="busy === 'discard'" :aria-label="t('editor.discard')" @click="discard"><Trash2 /></Button></Tooltip>
          <Button size="sm" :loading="busy === 'submit'" @click="openSubmit"><Send />{{ t('editor.submitForReview') }}</Button>
        </template>
      </template>
      <Tooltip :content="panelOpen ? t('editor.hidePanel') : t('editor.showPanel')">
        <Button variant="ghost" size="icon-sm" :aria-label="panelOpen ? t('editor.hidePanel') : t('editor.showPanel')" @click="panelOpen = !panelOpen"><PanelRightClose v-if="panelOpen" /><PanelRightOpen v-else /></Button>
      </Tooltip>
    </div>

    <div class="flex min-h-0 flex-1">
      <div class="min-w-0 flex-1">
        <div class="mx-auto w-full max-w-[760px] px-6 pb-24 pt-10 md:px-10">
          <template v-if="query.isLoading.value || mode === 'loading'">
            <Skeleton class="h-12 w-2/3" /><div class="mt-10 grid gap-3"><Skeleton v-for="i in 7" :key="i" class="h-4" :style="{ width: `${60 + ((i * 11) % 35)}%` }" /></div>
          </template>
          <EmptyState v-else-if="mode === 'error' || query.isError.value" :icon="CircleAlert" :title="t('editor.loadError')" :description="loadError ?? (query.error.value as Error)?.message">
            <Button variant="outline" @click="init">{{ t('common.retry') }}</Button>
          </EmptyState>
          <template v-else-if="doc && draft">
            <div v-if="readonly" class="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 py-3 text-sm">
              <Lock class="size-4 text-sky-600" />
              <p class="flex-1">{{ t('editor.inReviewNotice') }}</p>
              <Button size="xs" variant="outline" as-child><RouterLink :to="nav.review(doc.slug, lang)"><GitPullRequestArrow />{{ t('review.open') }}</RouterLink></Button>
            </div>
            <div v-if="rejection" class="mb-6 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm">
              <p class="flex items-center gap-2 font-medium text-red-700 dark:text-red-400"><CircleAlert class="size-4" />{{ t('editor.rejectedBy', { name: rejection.userName }) }}</p>
              <p v-if="rejection.comment" class="mt-1 pl-6">“{{ rejection.comment }}”</p>
            </div>
            <div v-if="draft.aiProposed" class="mb-6 flex items-center gap-2 text-sm"><Badge variant="ai"><Sparkles />{{ t('review.aiProposed') }}</Badge><span class="text-muted-foreground">{{ t('editor.aiProposedHint') }}</span></div>

            <textarea
              ref="titleEl" v-model="title" rows="1" :readonly="readonly" :placeholder="t('editor.titlePlaceholder')" :aria-label="t('editor.title')" maxlength="200"
              class="w-full resize-none overflow-hidden bg-transparent [field-sizing:content] text-[2.15rem] font-bold leading-tight tracking-tight outline-none placeholder:text-muted-foreground/50"
              @keydown.enter.prevent="editorRef?.commands.focus('start')"
            />
            <div class="mt-6">
              <DocEditor
                :key="`${editorKey}-${mode}`"
                :content="draft.contentJson" :provider="mode === 'collab' ? provider : null" :user="me" :editable="!readonly" :context="context"
                :quotes="quotes" :active-comment="activeComment"
                @update="onContent" @ready="onEditorReady" @comment="startComment" @comment-click="onCommentClick"
              />
            </div>
          </template>
        </div>
      </div>

      <!-- painel lateral -->
      <aside v-if="doc && draft" v-show="panelOpen" class="sticky top-[6.5rem] h-[calc(100dvh-6.5rem)] w-[360px] shrink-0 overflow-y-auto border-l bg-sidebar/60 scrollbar-thin max-lg:fixed max-lg:right-0 max-lg:z-30 max-lg:bg-background max-lg:shadow-xl">
        <Tabs v-model="panelTab" class="p-4">
          <TabsList class="grid w-full grid-cols-3">
            <TabsTrigger value="properties"><Settings2 />{{ t('editor.tabs.properties') }}</TabsTrigger>
            <TabsTrigger value="comments"><MessageSquare />{{ t('editor.tabs.comments') }}</TabsTrigger>
            <TabsTrigger value="review"><GitPullRequestArrow />{{ t('editor.tabs.review') }}</TabsTrigger>
          </TabsList>
          <TabsContent value="properties"><PropertiesPanel v-model:metadata="metadata" :doc="doc" :readonly="readonly" /></TabsContent>
          <TabsContent value="comments" force-mount :class="panelTab !== 'comments' ? 'hidden' : ''">
            <CommentsPanel
              v-model:pending-anchor="pendingAnchor" v-model:active="activeComment" :document-id="doc.id" :language="draft.language"
              @quotes="(q) => (quotes = q)"
            />
          </TabsContent>
          <TabsContent value="review"><ReviewPanel :status="review.data.value" :loading="review.isLoading.value" :doc-slug="doc.slug" :lang="lang" /></TabsContent>
        </Tabs>
      </aside>
    </div>

    <SubmitDialog v-model:open="submitOpen" :loading="busy === 'submit'" :missing-alt="missingAlt" @submit="submit" />
  </div>
</template>
