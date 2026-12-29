<script setup lang="ts">
import type { SiteInfo, SiteTree } from '#shared/types/site';

const props = defineProps<{
  site: SiteInfo;
  tree: SiteTree;
  base: string;
  imgSite: string;
  siteQuery: Record<string, string>;
  current?: string;
}>();

const menuOpen = ref(false);
const route = useRoute();
watch(() => route.fullPath, () => (menuOpen.value = false));
const logo = computed(() => logoUrl(props.imgSite, props.site));
const initial = computed(() => props.site.name.trim().charAt(0).toUpperCase() || 'D');
watch(menuOpen, (v) => {
  if (import.meta.client) document.body.style.overflow = v ? 'hidden' : '';
});
</script>

<template>
  <div class="min-h-screen">
    <a href="#conteudo" class="skip-link">Pular para o conteúdo</a>
    <header class="site-header">
      <div class="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 lg:px-6">
        <button type="button" class="icon-btn lg:hidden" aria-label="Abrir menu" @click="menuOpen = true">
          <AppIcon name="menu" :size="20" />
        </button>
        <NuxtLink :to="base || '/'" class="flex min-w-0 items-center gap-2.5 font-semibold tracking-tight">
          <img v-if="logo" :src="logo" :alt="site.name" class="h-8 w-auto max-w-[140px] object-contain" />
          <span v-else class="logo-badge">{{ initial }}</span>
          <span class="truncate text-[15px]">{{ site.name }}</span>
        </NuxtLink>
        <div class="ml-auto flex flex-1 items-center justify-end gap-2 lg:ml-8 lg:justify-start">
          <div class="hidden w-full max-w-md md:block">
            <SearchBox :base="base" :site-query="siteQuery" />
          </div>
        </div>
        <div class="flex items-center gap-1">
          <span v-if="site.tenantName && site.tenantName !== site.name" class="mr-2 hidden text-xs text-[var(--muted)] xl:inline">
            {{ site.tenantName }}
          </span>
          <ThemeToggle />
        </div>
      </div>
      <div class="px-4 pb-3 md:hidden">
        <SearchBox :base="base" :site-query="siteQuery" />
      </div>
    </header>

    <div class="mx-auto flex max-w-[1440px]">
      <aside class="sidebar hidden lg:block">
        <div class="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto px-4 py-8">
          <SiteNav :tree="tree" :base="base" :current="current" />
        </div>
      </aside>

      <!-- menu mobile -->
      <Transition name="fade">
        <div v-if="menuOpen" class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" @click="menuOpen = false" />
      </Transition>
      <Transition name="slide">
        <aside
          v-if="menuOpen"
          class="fixed inset-y-0 left-0 z-50 w-[85vw] max-w-xs overflow-y-auto border-r border-[var(--border)] bg-[var(--bg)] px-4 py-4 lg:hidden"
          aria-label="Menu"
        >
          <div class="mb-6 flex items-center justify-between">
            <span class="font-semibold">{{ site.name }}</span>
            <button type="button" class="icon-btn" aria-label="Fechar menu" @click="menuOpen = false">
              <AppIcon name="x" :size="20" />
            </button>
          </div>
          <SiteNav :tree="tree" :base="base" :current="current" @navigate="menuOpen = false" />
        </aside>
      </Transition>

      <main id="conteudo" class="min-w-0 flex-1">
        <slot />
      </main>
    </div>
  </div>
</template>
