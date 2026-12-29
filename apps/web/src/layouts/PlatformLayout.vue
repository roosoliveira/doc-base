<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ShieldHalf } from 'lucide-vue-next';
import DocBaseLogo from '@/components/layout/DocBaseLogo.vue';
import ThemeToggle from '@/components/layout/ThemeToggle.vue';
import UserMenu from '@/components/layout/UserMenu.vue';
import { Badge } from '@/components/ui';
import { PLATFORM_SECTIONS } from '@/views/platform/sections';
import { cn } from '@/lib/utils';

const { t } = useI18n();
</script>

<template>
  <div class="min-h-dvh bg-background">
    <header class="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-md">
      <div class="flex items-center gap-3">
        <RouterLink to="/" class="rounded-md"><DocBaseLogo with-text /></RouterLink>
        <Badge variant="warning"><ShieldHalf />{{ t('nav.platform') }}</Badge>
      </div>
      <div class="flex items-center gap-1"><ThemeToggle /><UserMenu /></div>
    </header>
    <div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:flex-row md:px-8 md:py-8">
      <aside class="md:sticky md:top-20 md:h-fit md:w-56 md:shrink-0">
        <nav class="flex gap-1 overflow-x-auto md:flex-col" :aria-label="t('nav.platform')">
          <RouterLink
            v-for="s in PLATFORM_SECTIONS" :key="s.path" :to="{ name: `platform-${s.path}` }"
            :class="cn('flex h-8 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2 text-[13.5px] text-foreground/75 transition-colors hover:bg-accent hover:text-foreground', $route.name === `platform-${s.path}` && 'bg-accent font-medium text-foreground')"
          >
            <component :is="s.icon" class="size-4 text-muted-foreground" />{{ t(s.labelKey) }}
          </RouterLink>
        </nav>
      </aside>
      <section class="min-w-0 flex-1 animate-in-fade"><RouterView /></section>
    </div>
  </div>
</template>
