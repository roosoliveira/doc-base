<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { BarChart3, FileText, Eye, Search, SearchX, Bot, Clock, CalendarClock, GitPullRequestArrow, EyeOff, Sparkles } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Badge, Skeleton, Select, EmptyState } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { formatDate } from '@/lib/format';
import { pgDate } from '@/api';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const days = ref<string | null>('30');
const nDays = computed(() => Number(days.value ?? 30));
const q = useQuery({ queryKey: computed(() => qk.analytics(apis.slug.value, nDays.value)), queryFn: () => apis.admin().analytics(nDays.value) });
const dayOptions = computed(() => ['7', '30', '90', '365'].map((d) => ({ value: d, label: t('admin.analytics.lastDays', { n: d }) })));

const a = computed(() => q.data.value);
const maxViews = computed(() => Math.max(1, ...(a.value?.topDocs ?? []).map((d) => d.total)));
const maxSearch = computed(() => Math.max(1, ...(a.value?.searches ?? []).map((d) => d.total)));
const aiViews = computed(() => (a.value?.topDocs ?? []).reduce((s, d) => s + d.aiViews, 0));
const humanViews = computed(() => (a.value?.topDocs ?? []).reduce((s, d) => s + d.humanViews, 0));
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const hours = (h: number) => (h < 1 ? t('admin.analytics.lessThanHour') : h < 48 ? t('admin.analytics.hours', { n: Math.round(h) }) : t('admin.analytics.daysN', { n: Math.round(h / 24) }));
const tiles = computed(() => {
  const x = a.value?.totals;
  if (!x) return [];
  return [
    { icon: FileText, label: t('admin.analytics.documents'), value: x.documents, sub: t('admin.analytics.published', { n: x.published }) },
    { icon: GitPullRequestArrow, label: t('admin.analytics.inReview'), value: x.inReview, sub: t('admin.analytics.avgApproval', { t: hours(a.value!.approval.avgHours) }) },
    { icon: CalendarClock, label: t('admin.analytics.overdue'), value: x.overdue, sub: t('admin.analytics.overdueSub'), warn: x.overdue > 0 },
    { icon: Search, label: t('admin.analytics.searches'), value: x.searches, sub: t('admin.analytics.zeroRate', { n: pct((a.value?.searches ?? []).reduce((s, d) => s + d.zeroResults, 0), x.searches) }) },
    { icon: Bot, label: t('admin.analytics.mcpSearches'), value: x.mcpSearches, sub: t('admin.analytics.ofSearches', { n: pct(x.mcpSearches, x.searches) }) },
  ];
});
const dayLabel = (d: string) => formatDate(pgDate(d) ?? d, { day: '2-digit', month: '2-digit' });
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.analytics')" :description="t('admin.desc.analytics')" :icon="BarChart3">
      <template #actions><Select v-model="days" :options="dayOptions" class="w-44" :aria-label="t('admin.analytics.period')" /></template>
    </PageHeader>

    <div v-if="q.isLoading.value" class="grid gap-4">
      <div class="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3"><Skeleton v-for="i in 5" :key="i" class="h-24" /></div>
      <Skeleton class="h-64" />
    </div>
    <div v-else-if="a" class="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div class="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
        <Card v-for="tile in tiles" :key="tile.label" class="p-4">
          <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><component :is="tile.icon" class="size-3.5" />{{ tile.label }}</p>
          <p class="mt-1.5 text-2xl font-semibold tabular-nums" :class="tile.warn && 'text-amber-600 dark:text-amber-400'">{{ tile.value.toLocaleString() }}</p>
          <p class="mt-0.5 truncate text-xs text-muted-foreground">{{ tile.sub }}</p>
        </Card>
      </div>

      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] gap-6">
        <Card :title="t('admin.analytics.topDocs')" :description="t('admin.analytics.topDocsDesc')">
          <div class="px-5 pb-5 pt-4">
            <div class="mb-3 flex gap-3 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-primary" />{{ t('admin.analytics.human') }}</span>
              <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-violet-500" />{{ t('admin.analytics.ai') }}</span>
            </div>
            <p v-if="!a.topDocs.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('admin.analytics.noViews') }}</p>
            <ul class="grid gap-2.5">
              <li v-for="d in a.topDocs" :key="d.id" class="grid gap-1">
                <div class="flex items-center justify-between gap-3 text-sm">
                  <RouterLink :to="nav.doc(d.slug)" class="truncate hover:text-primary hover:underline">{{ d.title }}</RouterLink>
                  <span class="shrink-0 tabular-nums text-muted-foreground">{{ d.total }}</span>
                </div>
                <div class="flex h-2 overflow-hidden rounded-full bg-muted" :title="`${d.humanViews} / ${d.aiViews}`">
                  <div class="h-full bg-primary" :style="{ width: `${(d.humanViews / maxViews) * 100}%` }" />
                  <div class="h-full bg-violet-500" :style="{ width: `${(d.aiViews / maxViews) * 100}%` }" />
                </div>
              </li>
            </ul>
          </div>
        </Card>

        <Card :title="t('admin.analytics.searchesPerDay')" :description="t('admin.analytics.searchesPerDayDesc')">
          <div class="px-5 pb-5 pt-4">
            <p v-if="!a.searches.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('admin.analytics.noSearches') }}</p>
            <div v-else class="flex h-40 items-end gap-1" role="img" :aria-label="t('admin.analytics.searchesPerDay')">
              <div v-for="d in a.searches" :key="d.day" class="group relative flex h-full min-w-0 flex-1 flex-col justify-end" :title="`${dayLabel(d.day)}: ${d.total} · ${t('admin.analytics.zero')} ${d.zeroResults} · MCP ${d.mcp}`">
                <div class="w-full rounded-t-sm bg-primary/70 transition group-hover:bg-primary" :style="{ height: `${(d.total / maxSearch) * 100}%` }">
                  <div class="w-full rounded-t-sm bg-amber-500" :style="{ height: `${pct(d.zeroResults, d.total)}%` }" />
                </div>
              </div>
            </div>
            <div v-if="a.searches.length" class="mt-1 flex justify-between text-[11px] text-muted-foreground">
              <span>{{ dayLabel(a.searches[0].day) }}</span><span>{{ dayLabel(a.searches[a.searches.length - 1].day) }}</span>
            </div>
            <div class="mt-3 flex gap-3 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-primary/70" />{{ t('admin.analytics.searches') }}</span>
              <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-amber-500" />{{ t('admin.analytics.zero') }}</span>
            </div>
          </div>
        </Card>

        <Card :title="t('admin.analytics.zeroResults')" :description="t('admin.analytics.zeroResultsDesc')">
          <div class="px-5 pb-5 pt-4">
            <EmptyState v-if="!a.zeroResults.length" compact :icon="SearchX" :title="t('admin.analytics.noZero')" />
            <ul v-else class="divide-y rounded-lg border">
              <li v-for="z in a.zeroResults" :key="z.query" class="flex items-center gap-3 px-3 py-2 text-sm">
                <SearchX class="size-4 shrink-0 text-amber-600" />
                <span class="min-w-0 flex-1 truncate font-medium">“{{ z.query }}”</span>
                <Badge v-for="s in z.sources" :key="s" :variant="s === 'mcp' ? 'ai' : 'secondary'" size="sm">{{ s === 'mcp' ? 'MCP' : t('admin.analytics.ui') }}</Badge>
                <span class="tabular-nums text-muted-foreground">{{ z.count }}×</span>
              </li>
            </ul>
          </div>
        </Card>

        <Card :title="t('admin.analytics.mcpUsage')" :description="t('admin.analytics.mcpUsageDesc')">
          <div class="grid gap-4 px-5 pb-5 pt-4">
            <div class="grid grid-cols-3 gap-3">
              <div class="rounded-lg border p-3"><p class="text-xs text-muted-foreground">{{ t('admin.analytics.mcpSearches') }}</p><p class="mt-1 text-xl font-semibold tabular-nums">{{ a.totals.mcpSearches }}</p></div>
              <div class="rounded-lg border p-3"><p class="text-xs text-muted-foreground">{{ t('admin.analytics.aiReads') }}</p><p class="mt-1 text-xl font-semibold tabular-nums">{{ aiViews }}</p></div>
              <div class="rounded-lg border p-3"><p class="text-xs text-muted-foreground">{{ t('admin.analytics.aiShare') }}</p><p class="mt-1 text-xl font-semibold tabular-nums">{{ pct(aiViews, aiViews + humanViews) }}%</p></div>
            </div>
            <div>
              <div class="mb-1 flex justify-between text-xs text-muted-foreground"><span>{{ t('admin.analytics.human') }}</span><span>{{ t('admin.analytics.ai') }}</span></div>
              <div class="flex h-3 overflow-hidden rounded-full bg-muted">
                <div class="h-full bg-primary" :style="{ width: `${pct(humanViews, aiViews + humanViews)}%` }" />
                <div class="h-full bg-violet-500" :style="{ width: `${pct(aiViews, aiViews + humanViews)}%` }" />
              </div>
            </div>
            <p class="flex gap-2 text-xs text-muted-foreground"><Sparkles class="size-3.5 shrink-0" />{{ t('admin.analytics.mcpHint') }}</p>
          </div>
        </Card>

        <Card :title="t('admin.analytics.overdueTitle')" :description="t('admin.analytics.overdueDesc')">
          <div class="px-5 pb-5 pt-4">
            <EmptyState v-if="!a.overdueReviews?.length" compact :icon="CalendarClock" :title="t('admin.analytics.noOverdue')" />
            <ul v-else class="max-h-96 divide-y overflow-y-auto rounded-lg border">
              <li v-for="d in a.overdueReviews" :key="d.id" class="flex items-center gap-3 px-3 py-2 text-sm">
                <Clock class="size-4 shrink-0 text-amber-600" />
                <div class="min-w-0 flex-1">
                  <RouterLink :to="nav.doc(d.slug)" class="block truncate font-medium hover:text-primary hover:underline">{{ d.title }}</RouterLink>
                  <p class="truncate text-xs text-muted-foreground">{{ d.spaceName }} · {{ d.ownerName ?? '—' }}</p>
                </div>
                <Badge variant="warning" size="sm" class="shrink-0" :title="formatDate(pgDate(d.reviewDueAt))">{{ t('admin.analytics.daysOverdue', { n: d.daysOverdue }, d.daysOverdue) }}</Badge>
              </li>
            </ul>
          </div>
        </Card>

        <Card :title="t('admin.analytics.neverViewed')" :description="t('admin.analytics.neverViewedDesc')">
          <div class="px-5 pb-5 pt-4">
            <EmptyState v-if="!a.neverViewed.length" compact :icon="Eye" :title="t('admin.analytics.allViewed')" />
            <ul v-else class="divide-y rounded-lg border">
              <li v-for="d in a.neverViewed" :key="d.id" class="flex items-center gap-3 px-3 py-2 text-sm">
                <EyeOff class="size-4 shrink-0 text-muted-foreground" />
                <RouterLink :to="nav.doc(d.slug)" class="min-w-0 flex-1 truncate hover:text-primary hover:underline">{{ d.title }}</RouterLink>
                <span class="shrink-0 text-xs text-muted-foreground">{{ d.spaceName }} · {{ formatDate(pgDate(d.publishedAt)) }}</span>
              </li>
            </ul>
          </div>
        </Card>
      </div>
    </div>
  </div>
</template>
