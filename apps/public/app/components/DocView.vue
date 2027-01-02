<script setup lang="ts">
import type { DocPage } from '#shared/types/site';

const route = useRoute();
const siteQuery = useSiteQuery();
if (!siteQuery.value) notFound('Site não encontrado');

const docSlug = computed(() => String(route.params.docSlug ?? ''));
const lang = computed(() => (typeof route.query.lang === 'string' && route.query.lang ? route.query.lang : undefined));
const query = computed(() => ({ ...siteQuery.value, doc: docSlug.value, ...(lang.value ? { lang: lang.value } : {}) }));

const { data, error } = await useFetch<DocPage>('/api/_doc', {
  query,
  key: computed(() => `doc:${JSON.stringify(query.value)}`),
});
if (error.value || !data.value) raiseFetchError(error.value ?? { statusCode: 404 });
watch(error, (e) => {
  if (e) showError({ statusCode: (e as any).statusCode ?? 500, statusMessage: e.statusCode === 404 ? 'Página não encontrada' : 'Erro ao carregar' });
});

const site = computed(() => data.value?.site);
useSiteTheme(site);
const doc = computed(() => data.value?.document);
/** Trilha da Coleção: com mais de 3 níveis, os do meio viram "…" (nomes no title) */
const trail = computed(() => {
  const c = doc.value?.collection;
  const path = c ? (c.path?.length ? c.path : [c]) : [];
  if (path.length <= 3) return path.map((p) => ({ name: p.name, hidden: '' }));
  return [
    { name: path[0].name, hidden: '' },
    { name: '', hidden: path.slice(1, -1).map((p) => p.name).join(' / ') },
    { name: path[path.length - 1].name, hidden: '' },
  ];
});
const canonical = useCanonical(() => (doc.value && doc.value.variants.length > 1 ? lang.value : undefined));
const description = computed(() => data.value?.excerpt || site.value?.description || `${doc.value?.title} — ${site.value?.name}`);
const publishedAt = computed(() => formatDate(doc.value?.published.publishedAt));
const variants = computed(() => doc.value?.variants ?? []);
const logo = computed(() => (data.value ? logoUrl(data.value.imgSite, data.value.site) : null));
const ogImage = computed(() => (logo.value ? new URL(logo.value, canonical.value).toString() : undefined));

useSeoMeta({
  title: () => (doc.value && site.value ? `${doc.value.title} · ${site.value.name}` : 'Documentação'),
  description,
  ogTitle: () => doc.value?.title,
  ogDescription: description,
  ogType: 'article',
  ogUrl: canonical,
  ogSiteName: () => site.value?.name,
  ogLocale: () => doc.value?.language?.replace('-', '_'),
  ogImage,
  articlePublishedTime: () => doc.value?.published.publishedAt,
  twitterCard: 'summary',
});
const origin = useRequestURL().origin;
useHead(() => ({
  htmlAttrs: { lang: doc.value?.language ?? 'pt-BR' },
  link: [
    { rel: 'canonical' as const, href: canonical.value },
    ...variants.value.map((v) => ({
      rel: 'alternate' as const,
      hreflang: v.language,
      href: `${origin}${route.path}?lang=${encodeURIComponent(v.language)}`,
      key: `alt-${v.language}`,
    })),
  ],
}));

// botões "copiar" nos blocos de código (somente cliente)
const article = ref<HTMLElement | null>(null);
function enhance() {
  const el = article.value;
  if (!el) return;
  el.querySelectorAll('pre').forEach((pre) => {
    if (pre.querySelector('.copy-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.textContent = 'Copiar';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.querySelector('code')?.textContent ?? pre.textContent ?? '');
        btn.textContent = 'Copiado!';
      } catch {
        btn.textContent = 'Erro';
      }
      setTimeout(() => (btn.textContent = 'Copiar'), 1600);
    });
    pre.appendChild(btn);
  });
}
onMounted(enhance);
watch(() => data.value?.html, () => nextTick(enhance));

// links internos do conteúdo navegam pelo router (sem recarregar)
function onContentClick(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest('a');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
  const href = a.getAttribute('href');
  if (href && href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/_img/')) {
    e.preventDefault();
    navigateTo(href);
  }
}
</script>

<template>
  <SiteShell
    v-if="data && doc"
    :site="data.site"
    :tree="data.tree"
    :base="data.base"
    :img-site="data.imgSite"
    :site-query="siteQuery!"
    :current="doc.slug"
  >
    <div class="flex">
      <article class="min-w-0 flex-1 px-5 py-10 sm:px-8 lg:px-12 lg:py-12">
        <div class="mx-auto max-w-[46rem]">
          <nav class="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-[var(--muted)]" aria-label="Trilha">
            <NuxtLink :to="data.base || '/'" class="hover:text-[var(--fg)]">{{ data.site.name }}</NuxtLink>
            <template v-for="(p, i) in trail" :key="i">
              <AppIcon name="chevron-right" :size="14" />
              <span v-if="p.hidden" class="cursor-default" :title="p.hidden" aria-label="Níveis intermediários">…</span>
              <span v-else class="max-w-[14rem] truncate">{{ p.name }}</span>
            </template>
          </nav>

          <header class="mb-8">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <h1 class="doc-title">{{ doc.title }}</h1>
              <div v-if="variants.length > 1" class="lang-switch" role="group" aria-label="Idioma">
                <AppIcon name="globe" :size="14" class="text-[var(--muted)]" />
                <NuxtLink
                  v-for="v in variants"
                  :key="v.language"
                  :to="{ path: route.path, query: { lang: v.language } }"
                  :class="{ active: v.language === doc.language }"
                  :hreflang="v.language"
                  :title="v.title"
                >
                  {{ languageName(v.language) }}
                </NuxtLink>
              </div>
            </div>
            <div class="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
              <span v-if="doc.type?.name" class="type-pill">{{ doc.type.name }}</span>
            </div>
          </header>

          <!-- eslint-disable-next-line vue/no-v-html -->
          <div ref="article" class="doc-content" @click="onContentClick" v-html="data.html" />

          <div class="mt-12 flex items-center gap-2 border-t border-[var(--border)] pt-5 text-sm text-[var(--muted)]">
            <AppIcon name="clock" :size="14" />
            <span>Versão v{{ doc.published.number }}<template v-if="publishedAt"> · publicado em {{ publishedAt }}</template></span>
          </div>

          <nav v-if="data.prev || data.next" class="mt-8 grid gap-3 sm:grid-cols-2" aria-label="Documentos anterior e próximo">
            <NuxtLink v-if="data.prev" :to="`${data.base}/${data.prev.slug}`" class="pager">
              <span class="pager-label"><AppIcon name="chevron-left" :size="14" /> Anterior</span>
              <span class="pager-title">{{ data.prev.title }}</span>
            </NuxtLink>
            <span v-else class="hidden sm:block" />
            <NuxtLink v-if="data.next" :to="`${data.base}/${data.next.slug}`" class="pager text-right">
              <span class="pager-label justify-end">Próximo <AppIcon name="chevron-right" :size="14" /></span>
              <span class="pager-title">{{ data.next.title }}</span>
            </NuxtLink>
          </nav>

          <SiteFooter :site="data.site" />
        </div>
      </article>

      <aside class="hidden w-64 shrink-0 xl:block">
        <div class="sticky top-16 max-h-[calc(100vh-4rem)] overflow-y-auto py-12 pr-6">
          <TableOfContents :items="data.toc" />
        </div>
      </aside>
    </div>
  </SiteShell>
</template>
