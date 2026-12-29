<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Settings } from 'lucide-vue-next';
import { ADMIN_SECTIONS } from '@/views/admin/sections';
import { useSessionStore } from '@/stores/session';
import { useTenantSlug } from '@/composables/useTenant';
import { cn } from '@/lib/utils';

const { t } = useI18n();
const session = useSessionStore();
const slug = useTenantSlug();
const groups = computed(() => (['organization', 'content', 'operations'] as const).map((g) => ({
  key: g,
  items: ADMIN_SECTIONS.filter((s) => s.group === g && (!s.ownerOnly || session.isOwner)),
})));
</script>

<template>
  <div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:flex-row md:px-8 md:py-8">
    <aside class="md:sticky md:top-20 md:h-fit md:w-56 md:shrink-0">
      <div class="mb-4 flex items-center gap-2 px-2">
        <Settings class="size-4 text-muted-foreground" />
        <h2 class="text-sm font-semibold">{{ t('nav.admin') }}</h2>
      </div>
      <nav class="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0" :aria-label="t('nav.admin')">
        <template v-for="g in groups" :key="g.key">
          <p class="hidden px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:block">{{ t(`admin.groups.${g.key}`) }}</p>
          <RouterLink
            v-for="s in g.items" :key="s.path" :to="{ name: `admin-${s.path}`, params: { tenant: slug } }"
            :class="cn('flex h-8 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2 text-[13.5px] text-foreground/75 transition-colors hover:bg-accent hover:text-foreground', $route.name === `admin-${s.path}` && 'bg-accent font-medium text-foreground')"
          >
            <component :is="s.icon" class="size-4 text-muted-foreground" />{{ t(s.labelKey) }}
          </RouterLink>
        </template>
      </nav>
    </aside>
    <section class="min-w-0 flex-1 animate-in-fade"><RouterView /></section>
  </div>
</template>
