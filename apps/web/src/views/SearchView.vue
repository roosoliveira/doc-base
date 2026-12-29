<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { Search, SearchX, ChevronRight, CalendarClock, SlidersHorizontal, X, FileText } from 'lucide-vue-next';
import { Input, Button, Badge, Checkbox, Select, TagsInput, Skeleton, EmptyState, Card } from '@/components/ui';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import { useApis, useSpaces, useDocumentTypes } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useSessionStore } from '@/stores/session';
import { highlight, stripMd } from '@/lib/highlight';
import { LANGUAGES, AUDIENCES, CRITICALITIES } from '@docbase/shared';
import type { SearchHit, SearchInput, Audience, Criticality } from '@/api';
import { cn } from '@/lib/utils';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const session = useSessionStore();
const spaces = useSpaces();
const types = useDocumentTypes();

const q = ref(typeof route.query.q === 'string' ? route.query.q : '');
const submitted = ref(q.value);
const spaceIds = ref<string[]>([]);
const typeKeys = ref<string[]>([]);
const tags = ref<string[]>([]);
const audience = ref<Audience | null>(null);
const criticality = ref<Criticality | null>(null);
const language = ref<string | null>(null);
const showFilters = ref(false);

watch(() => route.query.q, (v) => { if (typeof v === 'string' && v !== submitted.value) { q.value = v; submitted.value = v; } });
function submit() {
  submitted.value = q.value.trim();
  router.replace({ query: { ...route.query, q: submitted.value || undefined } });
}

const body = computed<SearchInput | null>(() => (submitted.value ? {
  query: submitted.value, limit: 30,
  spaceIds: spaceIds.value.length ? spaceIds.value : undefined,
  typeKeys: typeKeys.value.length ? typeKeys.value : undefined,
  tags: tags.value.length ? tags.value : undefined,
  audience: audience.value ?? undefined, criticality: criticality.value ?? undefined, language: language.value ?? undefined,
} : null));
const res = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'search', body.value]),
  queryFn: () => apis.tenant().search(body.value!),
  enabled: computed(() => !!body.value),
  staleTime: 10_000,
});

/** agrupa trechos por documento, mantendo a ordem retornada */
const grouped = computed(() => {
  const m = new Map<string, { doc: SearchHit; hits: SearchHit[] }>();
  for (const h of res.data.value?.hits ?? []) {
    if (!m.has(h.documentId)) m.set(h.documentId, { doc: h, hits: [] });
    m.get(h.documentId)!.hits.push(h);
  }
  return [...m.values()];
});
const activeFilters = computed(() => spaceIds.value.length + typeKeys.value.length + tags.value.length + (audience.value ? 1 : 0) + (criticality.value ? 1 : 0) + (language.value ? 1 : 0));
function clearFilters() {
  spaceIds.value = []; typeKeys.value = []; tags.value = []; audience.value = null; criticality.value = null; language.value = null;
}
const lists = { spaceIds, typeKeys };
function toggle(key: keyof typeof lists, v: string, on: boolean) {
  const list = lists[key];
  list.value = on ? [...list.value, v] : list.value.filter((x) => x !== v);
}
const typeIconByKey = computed(() => Object.fromEntries((types.data.value ?? []).map((x) => [x.key, x.icon])));
const langName = (c: string) => LANGUAGES.find((l) => l.code === c)?.name ?? c;
const docLink = (h: SearchHit) => ({ ...nav.doc(h.slug, h.language !== session.tenant?.defaultLanguage ? h.language : undefined), hash: h.headingPath.length ? `#${headingAnchor(h.headingPath[h.headingPath.length - 1])}` : '' });
const headingAnchor = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
    <form class="relative" role="search" @submit.prevent="submit">
      <Search class="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="q" :placeholder="t('search.pagePlaceholder')" class="h-12 rounded-xl pl-12 pr-28 text-base shadow-sm" autofocus :aria-label="t('search.title')" />
      <Button type="submit" class="absolute right-1.5 top-1/2 -translate-y-1/2">{{ t('search.submit') }}</Button>
    </form>

    <div class="mt-6 grid gap-8 lg:grid-cols-[240px_1fr]">
      <!-- filtros -->
      <aside :class="cn('lg:block', showFilters ? 'block' : 'hidden')">
        <div class="sticky top-20 grid gap-6 text-sm">
          <div class="flex items-center justify-between">
            <h2 class="flex items-center gap-2 font-semibold"><SlidersHorizontal class="size-4" />{{ t('search.filters') }}</h2>
            <Button v-if="activeFilters" variant="link" size="xs" @click="clearFilters">{{ t('search.clear') }}</Button>
          </div>
          <fieldset>
            <legend class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('nav.spaces') }}</legend>
            <label v-for="s in spaces.data.value" :key="s.id" class="flex cursor-pointer items-center gap-2 py-1">
              <Checkbox :model-value="spaceIds.includes(s.id)" @update:model-value="(v: boolean) => toggle('spaceIds', s.id, v)" />
              <span class="truncate">{{ s.name }}</span>
            </label>
          </fieldset>
          <fieldset>
            <legend class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('meta.type') }}</legend>
            <label v-for="ty in types.data.value" :key="ty.id" class="flex cursor-pointer items-center gap-2 py-1">
              <Checkbox :model-value="typeKeys.includes(ty.key)" @update:model-value="(v: boolean) => toggle('typeKeys', ty.key, v)" />
              <DocTypeIcon :icon="ty.icon" class="size-3.5 text-muted-foreground" /><span class="truncate">{{ ty.name }}</span>
            </label>
          </fieldset>
          <div class="grid gap-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('meta.tags') }}</span>
            <TagsInput v-model="tags" :placeholder="t('meta.tagsPlaceholder')" />
          </div>
          <div class="grid gap-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('meta.audience') }}</span>
            <Select v-model="audience" nullable :null-label="t('common.any')" :options="AUDIENCES.map((a) => ({ value: a, label: t(`meta.audiences.${a}`) }))" size="sm" />
          </div>
          <div class="grid gap-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('meta.criticality') }}</span>
            <Select v-model="criticality" nullable :null-label="t('common.any')" :options="CRITICALITIES.map((c) => ({ value: c, label: t(`meta.criticalities.${c}`) }))" size="sm" />
          </div>
          <div class="grid gap-1.5">
            <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('meta.language') }}</span>
            <Select v-model="language" nullable :null-label="t('common.default')" :options="LANGUAGES.map((l) => ({ value: l.code, label: l.name }))" size="sm" />
          </div>
        </div>
      </aside>

      <section class="min-w-0">
        <div class="mb-4 flex items-center justify-between gap-2">
          <p v-if="submitted && res.data.value" class="text-sm text-muted-foreground">{{ t('search.resultsFor', { n: grouped.length, q: submitted }) }}</p>
          <span v-else />
          <Button variant="outline" size="sm" class="lg:hidden" @click="showFilters = !showFilters">
            <SlidersHorizontal />{{ t('search.filters') }}<Badge v-if="activeFilters" variant="primary" size="sm">{{ activeFilters }}</Badge>
          </Button>
        </div>
        <div v-if="activeFilters" class="mb-4 flex flex-wrap gap-1.5">
          <Badge v-for="id in spaceIds" :key="id" variant="outline">{{ spaces.data.value?.find((s) => s.id === id)?.name }}<button type="button" :aria-label="t('common.remove')" @click="toggle('spaceIds', id, false)"><X /></button></Badge>
          <Badge v-for="k in typeKeys" :key="k" variant="outline">{{ types.data.value?.find((x) => x.key === k)?.name }}<button type="button" :aria-label="t('common.remove')" @click="toggle('typeKeys', k, false)"><X /></button></Badge>
          <Badge v-for="tg in tags" :key="tg" variant="outline">#{{ tg }}</Badge>
          <Badge v-if="audience" variant="outline">{{ t(`meta.audiences.${audience}`) }}</Badge>
          <Badge v-if="criticality" variant="outline">{{ t(`meta.criticalities.${criticality}`) }}</Badge>
          <Badge v-if="language" variant="outline">{{ langName(language) }}</Badge>
        </div>

        <Card v-if="!submitted"><EmptyState :icon="Search" :title="t('search.startTitle')" :description="t('search.startDesc')" /></Card>
        <div v-else-if="res.isFetching.value && !res.data.value" class="grid gap-4"><Skeleton v-for="i in 4" :key="i" class="h-32 rounded-xl" /></div>
        <Card v-else-if="res.isError.value"><EmptyState :icon="SearchX" :title="t('search.error')" :description="(res.error.value as Error)?.message" /></Card>
        <Card v-else-if="!grouped.length"><EmptyState :icon="SearchX" :title="t('search.noResults')" :description="t('search.noResultsDesc')" /></Card>
        <ol v-else :class="cn('grid gap-4 transition-opacity', res.isFetching.value && 'opacity-60')">
          <li v-for="g in grouped" :key="g.doc.documentId" class="rounded-xl border bg-card p-5 shadow-xs transition hover:border-primary/30">
            <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span class="font-medium text-foreground/70">{{ g.doc.spaceName }}</span>
              <ChevronRight class="size-3" />
              <span class="inline-flex items-center gap-1"><DocTypeIcon :icon="typeIconByKey[g.doc.typeKey]" class="size-3.5" />{{ g.doc.typeName }}</span>
              <Badge variant="outline" size="sm">v{{ g.doc.version }}</Badge>
              <Badge v-if="g.doc.language !== session.tenant?.defaultLanguage" variant="secondary" size="sm">{{ g.doc.language }}</Badge>
              <Badge v-if="g.doc.reviewOverdue" variant="destructive" size="sm"><CalendarClock />{{ t('doc.reviewOverdue') }}</Badge>
            </div>
            <RouterLink :to="nav.doc(g.doc.slug, g.doc.language !== session.tenant?.defaultLanguage ? g.doc.language : undefined)" class="mt-1.5 flex items-center gap-2 text-[17px] font-semibold tracking-tight hover:text-primary">
              <FileText class="size-4 text-muted-foreground" /><span v-html="highlight(g.doc.title, submitted)" />
            </RouterLink>
            <ul class="mt-3 grid gap-2.5">
              <li v-for="h in g.hits.slice(0, 3)" :key="h.chunkId">
                <RouterLink :to="docLink(h)" class="block rounded-lg border-l-2 border-primary/30 bg-muted/40 px-3 py-2 transition hover:border-primary hover:bg-muted/70">
                  <p v-if="h.headingPath.length" class="mb-1 flex flex-wrap items-center gap-1 text-xs font-medium text-muted-foreground">
                    <template v-for="(hp, i) in h.headingPath" :key="i"><ChevronRight v-if="i" class="size-3" />{{ hp }}</template>
                  </p>
                  <p class="line-clamp-3 text-sm leading-relaxed text-foreground/85" v-html="highlight(stripMd(h.content), submitted)" />
                </RouterLink>
              </li>
            </ul>
            <p v-if="g.hits.length > 3" class="mt-2 text-xs text-muted-foreground">{{ t('search.morePassages', { n: g.hits.length - 3 }) }}</p>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>
