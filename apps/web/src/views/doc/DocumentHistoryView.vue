<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { History, Sparkles, Eye, GitCompare, RotateCcw, ArrowLeft, X, FilePen } from 'lucide-vue-next';
import { Button, Badge, Card, Skeleton, EmptyState, Checkbox, confirm } from '@/components/ui';
import Breadcrumbs from '@/components/doc/Breadcrumbs.vue';
import DiffView from '@/components/doc/DiffView.vue';
import DocContent from '@/components/doc/DocContent.vue';
import MetaChips from '@/components/doc/MetaChips.vue';
import { useCurrentDocument, useInvalidateDoc } from '@/composables/useDocument';
import { useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useUiStore } from '@/stores/ui';
import { formatDateTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import type { HistoryEntry } from '@/api';

const { t } = useI18n();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const ui = useUiStore();
const invalidate = useInvalidateDoc();
const { query, doc, lang } = useCurrentDocument();
watch(doc, (d) => { if (d) ui.currentSpaceId = d.spaceId; }, { immediate: true });

const versions = useQuery({
  queryKey: computed(() => qk.versions(apis.slug.value, doc.value?.id ?? '', doc.value?.language)),
  queryFn: () => apis.docs().versions(doc.value!.id, doc.value!.language),
  enabled: computed(() => !!doc.value),
});
const selected = ref<string[]>([]);
const viewing = ref<string | null>(null);
const comparing = ref(false);
watch(() => versions.data.value, (vs) => { if (vs?.length && !viewing.value && !comparing.value) viewing.value = vs.find((v) => v.state === 'published')?.id ?? vs[0].id; });

function toggle(id: string, on: boolean) {
  selected.value = on ? [...selected.value.filter((x) => x !== id), id].slice(-2) : selected.value.filter((x) => x !== id);
}
const pair = computed(() => {
  if (selected.value.length !== 2 || !versions.data.value) return null;
  const vs = versions.data.value;
  const [a, b] = selected.value.map((id) => vs.find((v) => v.id === id)!).sort((x, y) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime());
  return { from: a, to: b };
});
const diff = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'diff', doc.value?.id, pair.value?.from.id, pair.value?.to.id]),
  queryFn: () => apis.docs().diff(doc.value!.id, pair.value!.from.id, pair.value!.to.id),
  enabled: computed(() => comparing.value && !!pair.value),
});
const version = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'version', viewing.value]),
  queryFn: () => apis.docs().version(doc.value!.id, viewing.value!),
  enabled: computed(() => !!viewing.value && !comparing.value),
});
function compare() { if (pair.value) comparing.value = true; }
function view(id: string) { comparing.value = false; viewing.value = id; }

const label = (v: HistoryEntry) => (v.number ? `v${v.number}` : t(`states.${v.state}`));
const STATE_VARIANT = { published: 'success', superseded: 'secondary', draft: 'warning', in_review: 'info' } as const;
const restoring = ref(false);
async function restore(v: HistoryEntry) {
  if (!doc.value) return;
  const hasDraft = !!doc.value.draft;
  if (!(await confirm({ title: t('history.restoreTitle', { v: label(v) }), description: hasDraft ? t('history.restoreDescOverwrite') : t('history.restoreDesc'), confirmText: t('history.restore') }))) return;
  restoring.value = true;
  try {
    await apis.docs().restoreVersion(doc.value.id, v.id);
    toast.success(t('history.restored', { v: label(v) }));
    invalidate(doc.value.id);
    router.push(nav.edit(doc.value.slug, lang.value));
  } catch (e) { toast.error(e); } finally { restoring.value = false; }
}
const viewingEntry = computed(() => versions.data.value?.find((v) => v.id === viewing.value));
</script>

<template>
  <div class="mx-auto w-full max-w-7xl px-4 py-8 md:px-8">
    <div v-if="query.isLoading.value" class="grid gap-4"><Skeleton class="h-6 w-64" /><Skeleton class="h-96" /></div>
    <EmptyState v-else-if="query.isError.value" :icon="History" :title="t('common.error')" :description="(query.error.value as Error)?.message" />
    <template v-else-if="doc">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs :space="doc.space" :collection="doc.collection" :current="doc.title" :current-to="nav.doc(doc.slug, lang)" />
        <Button variant="ghost" size="sm" as-child><RouterLink :to="nav.doc(doc.slug, lang)"><ArrowLeft />{{ t('common.back') }}</RouterLink></Button>
      </div>
      <h1 class="mt-4 flex items-center gap-2 text-2xl font-semibold tracking-tight"><History class="size-5 text-muted-foreground" />{{ t('history.title') }}</h1>
      <p class="mt-1 text-sm text-muted-foreground">{{ t('history.subtitle') }}</p>

      <div class="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside class="grid content-start gap-3">
          <div class="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
            <span class="text-muted-foreground">{{ t('history.selectTwo', { n: selected.length }) }}</span>
            <div class="flex gap-1">
              <Button v-if="selected.length" size="icon-xs" variant="ghost" :aria-label="t('search.clear')" @click="selected = []; comparing = false"><X /></Button>
              <Button size="xs" :disabled="selected.length !== 2" @click="compare"><GitCompare />{{ t('history.compare') }}</Button>
            </div>
          </div>
          <div v-if="versions.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 5" :key="i" class="h-20 rounded-xl" /></div>
          <ol v-else class="relative grid gap-2">
            <li
              v-for="v in versions.data.value" :key="v.id"
              :class="cn('group rounded-xl border bg-card p-3 transition', viewing === v.id && !comparing && 'border-primary/50 ring-2 ring-primary/15', selected.includes(v.id) && 'bg-primary-soft/50')"
            >
              <div class="flex items-start gap-3">
                <Checkbox :model-value="selected.includes(v.id)" class="mt-1" :aria-label="t('history.selectVersion', { v: label(v) })" @update:model-value="(on: boolean) => toggle(v.id, on)" />
                <button type="button" class="min-w-0 flex-1 text-left" @click="view(v.id)">
                  <p class="flex flex-wrap items-center gap-1.5">
                    <span class="font-mono text-sm font-semibold">{{ label(v) }}</span>
                    <Badge :variant="STATE_VARIANT[v.state]" size="sm">{{ t(`states.${v.state}`) }}</Badge>
                    <Badge v-if="v.aiProposed" variant="ai" size="sm"><Sparkles />IA</Badge>
                  </p>
                  <p v-if="v.changeNote" class="mt-1 line-clamp-2 text-sm text-foreground/80">{{ v.changeNote }}</p>
                  <p class="mt-1 text-xs text-muted-foreground">{{ v.authorName ?? '—' }} · {{ formatDateTime(v.publishedAt ?? v.submittedAt ?? v.updatedAt) }}</p>
                </button>
              </div>
            </li>
          </ol>
        </aside>

        <section class="min-w-0">
          <template v-if="comparing && pair">
            <div class="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <GitCompare class="size-4 text-muted-foreground" />
              <Badge variant="outline" class="font-mono">{{ label(pair.from) }}</Badge>→<Badge variant="outline" class="font-mono">{{ label(pair.to) }}</Badge>
            </div>
            <div v-if="diff.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 10" :key="i" class="h-5" /></div>
            <DiffView v-else-if="diff.data.value" :diff="diff.data.value" />
          </template>
          <Card v-else-if="viewing" :padded="false">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
              <div class="flex items-center gap-2 text-sm"><Eye class="size-4 text-muted-foreground" />{{ t('history.viewing', { v: viewingEntry ? label(viewingEntry) : '' }) }}</div>
              <div class="flex gap-2">
                <Button v-if="viewingEntry?.state === 'draft' && doc.canEdit" size="xs" variant="outline" as-child><RouterLink :to="nav.edit(doc.slug, lang)"><FilePen />{{ t('doc.openEditor') }}</RouterLink></Button>
                <Button v-if="doc.canEdit && viewingEntry && ['published', 'superseded'].includes(viewingEntry.state) && viewingEntry.id !== doc.published?.id" size="xs" :loading="restoring" @click="restore(viewingEntry)"><RotateCcw />{{ t('history.restore') }}</Button>
              </div>
            </div>
            <div class="px-6 py-8 md:px-10">
              <div v-if="version.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 8" :key="i" class="h-4" /></div>
              <template v-else-if="version.data.value">
                <h2 class="text-3xl font-bold tracking-tight">{{ version.data.value.title }}</h2>
                <MetaChips class="mt-3" :metadata="version.data.value.metadata" :version="version.data.value.number" />
                <DocContent :key="version.data.value.id" class="mt-8" :content="version.data.value.contentJson" :tenant="apis.slug.value" />
              </template>
            </div>
          </Card>
          <EmptyState v-else :icon="History" :title="t('history.pickTitle')" :description="t('history.pickDesc')" />
        </section>
      </div>
    </template>
  </div>
</template>
