<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { toast as sonner } from 'vue-sonner';
import {
  Pencil, History, MessageSquarePlus, FileDown, Languages, Archive, ArchiveRestore, Trash2, FolderInput, ShieldCheck, Settings2, MoreHorizontal,
  CalendarClock, CheckCircle2, FileQuestion, Link2, GitPullRequestArrow, FilePen, UserRound, Clock, Info, Lock, MessageSquareText, Sparkles,
} from 'lucide-vue-next';
import {
  Button, Badge, Skeleton, EmptyState, Select, Tooltip, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, confirm,
} from '@/components/ui';
import DocContent from '@/components/doc/DocContent.vue';
import Toc from '@/components/doc/Toc.vue';
import Breadcrumbs from '@/components/doc/Breadcrumbs.vue';
import MetaChips from '@/components/doc/MetaChips.vue';
import SuggestionDialog from '@/components/doc/dialogs/SuggestionDialog.vue';
import TranslationsDialog from '@/components/doc/dialogs/TranslationsDialog.vue';
import MoveDialog from '@/components/doc/dialogs/MoveDialog.vue';
import PropertiesDialog from '@/components/doc/dialogs/PropertiesDialog.vue';
import PermissionsDialog from '@/components/doc/dialogs/PermissionsDialog.vue';
import { useCurrentDocument, useInvalidateDoc } from '@/composables/useDocument';
import { useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useRecentDocs } from '@/composables/useRecentDocs';
import { waitForJob } from '@/composables/useJobPolling';
import { useSessionStore } from '@/stores/session';
import { useUiStore } from '@/stores/ui';
import { LANGUAGES } from '@docbase/shared';
import { formatDate, relativeTime, renderMentions } from '@/lib/format';
import { toast } from '@/lib/toast';
import { isApiError } from '@/api';
import type { TocItem } from '@/editor/extensions';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const ui = useUiStore();
const apis = useApis();
const nav = useTenantNav();
const recents = useRecentDocs();
const invalidate = useInvalidateDoc();
const { query, doc, lang } = useCurrentDocument({ recordView: true });

const toc = ref<TocItem[]>([]);
watch(doc, (d) => {
  if (!d) return;
  ui.currentSpaceId = d.spaceId;
  recents.push({ slug: d.slug, title: d.title, spaceName: d.space.name });
}, { immediate: true });

const backlinks = useQuery({
  queryKey: computed(() => qk.backlinks(apis.slug.value, doc.value?.id ?? '')),
  queryFn: () => apis.docs().backlinks(doc.value!.id),
  enabled: computed(() => !!doc.value?.published),
});
const suggestions = useQuery({
  queryKey: computed(() => qk.comments(apis.slug.value, doc.value?.id ?? '', doc.value?.language)),
  queryFn: () => apis.docs().comments(doc.value!.id, doc.value!.language),
  enabled: computed(() => !!doc.value?.published),
  select: (cs) => cs.filter((c) => c.kind === 'suggestion' && !c.parentId),
});

const canEdit = computed(() => !!doc.value?.canEdit);
const isOwner = computed(() => doc.value?.owner?.id === session.user?.id);
const draftState = computed(() => doc.value?.draft?.state ?? null);
const langName = (c: string) => LANGUAGES.find((l) => l.code === c)?.name ?? c;
const langOptions = computed(() => (doc.value?.variants ?? []).filter((v) => v.published || canEdit.value).map((v) => ({ value: v.language, label: langName(v.language) })));
const currentLang = computed({
  get: () => doc.value?.language ?? null,
  set: (v) => router.replace({ query: { ...route.query, lang: v && v !== doc.value?.defaultLanguage ? v : undefined } }),
});
const requestedLangMissing = computed(() => !!lang.value && !!doc.value && doc.value.languageFallback);

const dialogs = ref({ suggestion: false, translations: false, move: false, properties: false, permissions: false });
const suggestionQuote = ref<string | null>(null);
function suggest() {
  const sel = window.getSelection()?.toString().trim();
  suggestionQuote.value = sel && sel.length < 600 ? sel : null;
  dialogs.value.suggestion = true;
}

async function exportPdf() {
  if (!doc.value) return;
  const id = sonner.loading(t('doc.pdf.generating'));
  try {
    const { jobId } = await apis.docs().exportPdf(doc.value.id, doc.value.language);
    const job = await waitForJob(apis.slug.value, jobId);
    const url = job.downloadUrl ?? job.result?.downloadUrl ?? job.result?.url;
    sonner.dismiss(id);
    if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${doc.value.slug}.pdf`;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast.success(t('doc.pdf.ready'));
    } else toast.warning(t('doc.pdf.noUrl'));
  } catch (e) {
    sonner.dismiss(id);
    toast.error(e);
  }
}
async function setArchived(archived: boolean) {
  if (!doc.value) return;
  if (archived && !(await confirm({ title: t('doc.archive.title'), description: t('doc.archive.desc'), confirmText: t('doc.actions.archive') }))) return;
  try {
    await apis.docs().archive(doc.value.id, archived);
    toast.success(archived ? t('doc.archive.done') : t('doc.archive.undone'));
    invalidate(doc.value.id);
  } catch (e) { toast.error(e); }
}
async function moveToTrash() {
  if (!doc.value) return;
  if (!(await confirm({ title: t('doc.trash.title'), description: t('doc.trash.desc'), confirmText: t('doc.actions.trash'), destructive: true }))) return;
  try {
    await apis.docs().trash(doc.value.id);
    toast.success(t('doc.trash.done'));
    invalidate(doc.value.id);
    router.push(nav.space(doc.value.space.slug));
  } catch (e) { toast.error(e); }
}
async function confirmReview() {
  if (!doc.value) return;
  try {
    const r = await apis.docs().confirmReview(doc.value.id);
    toast.success(t('pending.reviewConfirmed', { date: formatDate(r.reviewDueAt) }));
    invalidate(doc.value.id);
  } catch (e) { toast.error(e); }
}
const notFound = computed(() => query.isError.value && isApiError(query.error.value) && ['not_found', 'forbidden'].includes(query.error.value.code));
</script>

<template>
  <div class="mx-auto flex w-full max-w-[1200px] gap-10 px-4 py-8 md:px-8 xl:py-10">
    <!-- carregando -->
    <div v-if="query.isLoading.value" class="mx-auto w-full max-w-[720px]">
      <Skeleton class="h-4 w-40" /><Skeleton class="mt-6 h-10 w-3/4" /><Skeleton class="mt-4 h-6 w-1/2" />
      <div class="mt-10 grid gap-3"><Skeleton v-for="i in 8" :key="i" class="h-4" :style="{ width: `${70 + ((i * 13) % 30)}%` }" /></div>
    </div>
    <EmptyState v-else-if="notFound" class="mx-auto" :icon="FileQuestion" :title="t('doc.notFound')" :description="t('doc.notFoundDesc')">
      <Button variant="outline" as-child><RouterLink :to="nav.home()">{{ t('common.goHome') }}</RouterLink></Button>
    </EmptyState>
    <EmptyState v-else-if="query.isError.value" class="mx-auto" :icon="FileQuestion" :title="t('common.error')" :description="(query.error.value as Error)?.message" />

    <template v-else-if="doc">
      <article class="mx-auto w-full min-w-0 max-w-[720px] animate-in-fade">
        <!-- topo: breadcrumbs + ações -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <Breadcrumbs :space="doc.space" :collection="doc.collection" />
          <div class="flex items-center gap-1.5">
            <RouterLink v-if="draftState === 'in_review'" :to="nav.review(doc.slug, lang)">
              <Badge variant="info" class="cursor-pointer hover:brightness-95"><GitPullRequestArrow />{{ t('doc.inReview') }}<Sparkles v-if="doc.draft?.aiProposed" /></Badge>
            </RouterLink>
            <RouterLink v-else-if="draftState === 'draft' && canEdit" :to="nav.edit(doc.slug, lang)">
              <Badge variant="warning" class="cursor-pointer hover:brightness-95"><FilePen />{{ t('doc.draftInProgress') }}</Badge>
            </RouterLink>
            <Select v-if="langOptions.length > 1" v-model="currentLang" :options="langOptions" size="sm" class="h-8 w-auto min-w-32" />
            <Button v-if="canEdit" size="sm" as-child><RouterLink :to="nav.edit(doc.slug, lang)"><Pencil />{{ t('doc.actions.edit') }}</RouterLink></Button>
            <Button v-else-if="doc.published" size="sm" variant="outline" @click="suggest"><MessageSquarePlus />{{ t('doc.actions.suggest') }}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger as-child><Button variant="ghost" size="icon-sm" :aria-label="t('common.moreActions')"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent class="w-56">
                <DropdownMenuItem v-if="canEdit" @select="router.push(nav.edit(doc.slug, lang))"><Pencil />{{ t('doc.actions.edit') }}</DropdownMenuItem>
                <DropdownMenuItem @select="router.push(nav.history(doc.slug, lang))"><History />{{ t('doc.actions.history') }}</DropdownMenuItem>
                <DropdownMenuItem v-if="doc.published" @select="suggest"><MessageSquarePlus />{{ t('doc.actions.suggest') }}</DropdownMenuItem>
                <DropdownMenuItem v-if="doc.published" @select="exportPdf"><FileDown />{{ t('doc.actions.exportPdf') }}</DropdownMenuItem>
                <template v-if="canEdit">
                  <DropdownMenuSeparator />
                  <DropdownMenuItem @select="dialogs.translations = true"><Languages />{{ t('doc.actions.translations') }}</DropdownMenuItem>
                  <DropdownMenuItem @select="dialogs.properties = true"><Settings2 />{{ t('doc.actions.properties') }}</DropdownMenuItem>
                  <DropdownMenuItem @select="dialogs.move = true"><FolderInput />{{ t('doc.actions.move') }}</DropdownMenuItem>
                  <DropdownMenuItem v-if="session.isAdmin" @select="dialogs.permissions = true"><ShieldCheck />{{ t('doc.actions.permissions') }}</DropdownMenuItem>
                  <DropdownMenuItem v-if="doc.reviewIntervalDays" @select="confirmReview"><CheckCircle2 />{{ t('doc.confirmReview') }}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem v-if="doc.status === 'archived'" @select="setArchived(false)"><ArchiveRestore />{{ t('doc.actions.unarchive') }}</DropdownMenuItem>
                  <DropdownMenuItem v-else @select="setArchived(true)"><Archive />{{ t('doc.actions.archive') }}</DropdownMenuItem>
                  <DropdownMenuItem destructive @select="moveToTrash"><Trash2 />{{ t('doc.actions.trash') }}</DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <!-- avisos -->
        <div v-if="doc.reviewOverdue" class="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm">
          <CalendarClock class="size-4 shrink-0 text-red-600" />
          <p class="flex-1"><b class="font-semibold text-red-700 dark:text-red-400">{{ t('doc.reviewOverdue') }}</b> · {{ t('doc.reviewOverdueDesc', { date: formatDate(doc.reviewDueAt) }) }}</p>
          <Button v-if="canEdit && (isOwner || session.isAdmin)" size="xs" variant="outline" @click="confirmReview"><CheckCircle2 />{{ t('doc.confirmReview') }}</Button>
        </div>
        <div v-if="doc.status === 'archived'" class="mt-6 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm"><Archive class="size-4 text-amber-600" />{{ t('doc.archivedNotice') }}</div>
        <div v-if="doc.status === 'trashed'" class="mt-6 flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm"><Trash2 class="size-4 text-red-600" />{{ t('doc.trashedNotice') }}</div>
        <div v-if="requestedLangMissing" class="mt-6 flex items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 py-3 text-sm">
          <Info class="size-4 text-sky-600" />{{ t('doc.langFallback', { requested: langName(lang!), shown: langName(doc.language) }) }}
        </div>

        <!-- título e metadados -->
        <h1 class="mt-6 text-[2.15rem] font-bold leading-[1.15] tracking-tight text-foreground">{{ doc.title }}</h1>
        <MetaChips class="mt-4" :type="doc.type" :version="doc.published?.number" :metadata="doc.published?.metadata" :language="doc.language" :show-language="doc.variants.length > 1" />
        <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b pb-6 text-[13px] text-muted-foreground">
          <span v-if="doc.owner" class="flex items-center gap-1.5"><UserRound class="size-3.5" />{{ t('doc.ownerIs', { name: doc.owner.name }) }}</span>
          <span v-if="doc.published" class="flex items-center gap-1.5"><Clock class="size-3.5" />{{ t('doc.publishedOn', { date: formatDate(doc.published.publishedAt) }) }}</span>
          <Tooltip v-if="doc.reviewDueAt" :content="t('doc.reviewDueHint')">
            <span :class="['flex items-center gap-1.5', doc.reviewOverdue && 'text-red-600']"><CalendarClock class="size-3.5" />{{ t('doc.reviewDue', { date: formatDate(doc.reviewDueAt) }) }}</span>
          </Tooltip>
        </div>

        <!-- conteúdo -->
        <div v-if="doc.published" class="mt-8">
          <DocContent :key="doc.published.id" :content="doc.published.contentJson" :tenant="apis.slug.value" @toc="(i: TocItem[]) => (toc = i)" />
        </div>
        <EmptyState v-else :icon="FilePen" :title="t('doc.notPublishedTitle')" :description="t('doc.notPublishedDesc')" class="mt-8 rounded-xl border border-dashed">
          <Button v-if="canEdit" as-child><RouterLink :to="nav.edit(doc.slug, lang)"><Pencil />{{ t('doc.openEditor') }}</RouterLink></Button>
        </EmptyState>

        <!-- rodapé -->
        <footer v-if="doc.published" class="mt-14 grid gap-8 border-t pt-8">
          <div v-if="doc.published.changeNote" class="text-sm text-muted-foreground">
            <p class="text-xs font-semibold uppercase tracking-wider">{{ t('doc.lastChange', { n: doc.published.number }) }}</p>
            <p class="mt-1 italic">“{{ doc.published.changeNote }}”</p>
            <RouterLink :to="nav.history(doc.slug, lang)" class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><History class="size-3.5" />{{ t('doc.viewHistory') }}</RouterLink>
          </div>
          <section v-if="backlinks.data.value?.length">
            <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold"><Link2 class="size-4 text-muted-foreground" />{{ t('doc.backlinks') }}</h2>
            <div class="grid gap-2 sm:grid-cols-2">
              <RouterLink v-for="b in backlinks.data.value" :key="b.id" :to="nav.doc(b.slug)" class="rounded-lg border bg-card px-3 py-2.5 text-sm transition hover:border-primary/40 hover:shadow-xs">
                <p class="truncate font-medium">{{ b.title }}</p>
                <p class="truncate text-xs text-muted-foreground">{{ b.spaceName }}</p>
              </RouterLink>
            </div>
          </section>
          <section v-if="suggestions.data.value?.length" id="sugestoes">
            <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold"><MessageSquareText class="size-4 text-muted-foreground" />{{ t('doc.suggestion.listTitle') }}</h2>
            <ul class="grid gap-2">
              <li v-for="s in suggestions.data.value" :key="s.id" class="rounded-lg border bg-card px-4 py-3 text-sm">
                <blockquote v-if="s.anchor?.quote" class="mb-1.5 border-l-2 border-amber-500 pl-2 text-xs italic text-muted-foreground">“{{ s.anchor.quote }}”</blockquote>
                <p class="whitespace-pre-line">{{ renderMentions(s.body) }}</p>
                <p class="mt-1 text-xs text-muted-foreground">{{ s.authorName }} · {{ relativeTime(s.createdAt) }}</p>
              </li>
            </ul>
          </section>
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3 text-sm">
            <span class="text-muted-foreground">{{ t('doc.helpful') }}</span>
            <Button size="sm" variant="outline" @click="suggest"><MessageSquarePlus />{{ t('doc.actions.suggest') }}</Button>
          </div>
        </footer>
      </article>

      <!-- índice lateral -->
      <aside class="sticky top-24 hidden h-fit max-h-[calc(100dvh-7rem)] w-56 shrink-0 overflow-y-auto scrollbar-thin xl:block">
        <Toc :items="toc" />
        <div v-if="!doc.canEdit && !doc.published" class="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><Lock class="size-3.5" />{{ t('doc.readOnly') }}</div>
      </aside>

      <SuggestionDialog v-model:open="dialogs.suggestion" :document-id="doc.id" :language="doc.language" :owner-name="doc.owner?.name" :quote="suggestionQuote" @sent="suggestions.refetch()" />
      <TranslationsDialog v-if="canEdit" v-model:open="dialogs.translations" :doc="doc" />
      <MoveDialog v-if="canEdit" v-model:open="dialogs.move" :doc="doc" />
      <PropertiesDialog v-if="canEdit" v-model:open="dialogs.properties" :doc="doc" />
      <PermissionsDialog v-if="session.isAdmin" v-model:open="dialogs.permissions" :document-id="doc.id" :title="doc.title" />
    </template>
  </div>
</template>
