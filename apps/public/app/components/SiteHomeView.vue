<script setup lang="ts">
import type { SiteHome, TreeCollectionNode, TreeDoc } from '#shared/types/site';
import { flattenTree, collectionTree } from '#shared/utils/slug';

type HomeData = SiteHome & { base: string; imgSite: string };

const siteQuery = useSiteQuery();
if (!siteQuery.value) notFound('Site não encontrado');

const { data, error } = await useFetch<HomeData>('/api/_site', {
  query: siteQuery,
  key: computed(() => `site:${JSON.stringify(siteQuery.value)}`),
});
if (error.value || !data.value) raiseFetchError(error.value ?? { statusCode: 404 });

const site = computed(() => data.value?.site);
useSiteTheme(site);
const canonical = useCanonical();
const first = computed(() => (data.value ? flattenTree(data.value.tree)[0] : undefined));
// uma seção por Coleção de topo; as subcoleções viram subtítulos com o caminho
const sections = computed(() => (collectionTree(data.value?.tree.collections ?? []) as TreeCollectionNode[]).map((root) => {
  const groups: { id: string; path: string[]; documents: TreeDoc[] }[] = [];
  const walk = (n: TreeCollectionNode, path: string[]) => {
    if (n.documents.length) groups.push({ id: n.id, path, documents: n.documents });
    n.children.forEach((c) => walk(c, [...path, c.name]));
  };
  root.children.forEach((c) => walk(c, [c.name]));
  return { ...root, groups };
}));
const total = computed(() => (data.value ? flattenTree(data.value.tree).length : 0));
const description = computed(() => site.value?.description || `Documentação pública de ${site.value?.tenantName ?? site.value?.name}`);
const logo = computed(() => (data.value ? logoUrl(data.value.imgSite, data.value.site) : null));
const ogImage = computed(() => (logo.value ? new URL(logo.value, canonical.value).toString() : undefined));

useSeoMeta({
  title: () => site.value?.name ?? 'Documentação',
  description,
  ogTitle: () => site.value?.name,
  ogDescription: description,
  ogType: 'website',
  ogUrl: canonical,
  ogSiteName: () => site.value?.name,
  ogImage,
  twitterCard: 'summary',
});
useHead({ link: [{ rel: 'canonical', href: canonical }] });
</script>

<template>
  <SiteShell v-if="data" :site="data.site" :tree="data.tree" :base="data.base" :img-site="data.imgSite" :site-query="siteQuery!">
    <div class="mx-auto max-w-4xl px-5 py-12 sm:px-8 lg:py-16">
      <section class="hero">
        <p class="eyebrow">{{ data.site.tenantName }}</p>
        <h1 class="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">{{ data.site.name }}</h1>
        <p v-if="data.site.description" class="mt-4 max-w-2xl text-lg leading-relaxed text-[var(--muted)]">
          {{ data.site.description }}
        </p>
        <div class="mt-8 flex flex-wrap items-center gap-3">
          <NuxtLink v-if="first" :to="`${data.base}/${first.slug}`" class="btn-primary">
            Começar a ler <AppIcon name="arrow-right" :size="16" />
          </NuxtLink>
          <span class="text-sm text-[var(--muted)]">{{ total }} {{ total === 1 ? 'documento publicado' : 'documentos publicados' }}</span>
        </div>
      </section>

      <section v-if="data.tree.documents.length" class="mt-14">
        <h2 class="section-title">Documentos</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <NuxtLink v-for="d in data.tree.documents" :key="d.id" :to="`${data.base}/${d.slug}`" class="doc-card">
            <AppIcon name="file" :size="18" class="text-[var(--accent)]" />
            <div class="min-w-0">
              <p class="truncate font-medium">{{ d.title }}</p>
              <p v-if="d.typeName" class="text-xs text-[var(--muted)]">{{ d.typeName }}</p>
            </div>
          </NuxtLink>
        </div>
      </section>

      <section v-for="c in sections" :key="c.id" class="mt-12">
        <h2 class="section-title"><AppIcon name="folder" :size="16" class="text-[var(--accent)]" /> {{ c.name }}</h2>
        <div v-if="c.documents.length" class="grid gap-3 sm:grid-cols-2">
          <NuxtLink v-for="d in c.documents" :key="d.id" :to="`${data.base}/${d.slug}`" class="doc-card">
            <AppIcon name="file" :size="18" class="text-[var(--accent)]" />
            <div class="min-w-0">
              <p class="truncate font-medium">{{ d.title }}</p>
              <p v-if="d.typeName" class="text-xs text-[var(--muted)]">{{ d.typeName }}</p>
            </div>
          </NuxtLink>
        </div>
        <template v-for="g in c.groups" :key="g.id">
          <h3 class="mb-3 mt-6 text-sm font-semibold text-[var(--muted)]">{{ g.path.join(' / ') }}</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <NuxtLink v-for="d in g.documents" :key="d.id" :to="`${data.base}/${d.slug}`" class="doc-card">
              <AppIcon name="file" :size="18" class="text-[var(--accent)]" />
              <div class="min-w-0">
                <p class="truncate font-medium">{{ d.title }}</p>
                <p v-if="d.typeName" class="text-xs text-[var(--muted)]">{{ d.typeName }}</p>
              </div>
            </NuxtLink>
          </div>
        </template>
        <p v-if="!c.documents.length && !c.groups.length" class="text-sm text-[var(--muted)]">Nenhum documento publicado nesta coleção.</p>
      </section>

      <div v-if="!total" class="mt-14 rounded-xl border border-dashed border-[var(--border)] p-10 text-center text-[var(--muted)]">
        Ainda não há documentos publicados neste site.
      </div>

      <SiteFooter :site="data.site" />
    </div>
  </SiteShell>
</template>
