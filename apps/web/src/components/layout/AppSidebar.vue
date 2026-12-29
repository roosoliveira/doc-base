<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Inbox, Search, KeyRound, Trash2, Settings, Plus, ChevronsUpDown, Check, LayoutGrid } from 'lucide-vue-next';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel, Button, Skeleton } from '@/components/ui';
import SpaceIcon from './SpaceIcon.vue';
import SpaceTree from './SpaceTree.vue';
import { useSpaces } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useUiStore } from '@/stores/ui';
import { useSessionStore } from '@/stores/session';
import { cn } from '@/lib/utils';

const { t } = useI18n();
const router = useRouter();
const nav = useTenantNav();
const ui = useUiStore();
const session = useSessionStore();
const spaces = useSpaces();

const lastKey = computed(() => `docbase.space.${session.slug}`);
const current = computed(() => {
  const list = spaces.data.value ?? [];
  return list.find((s) => s.id === ui.currentSpaceId) ?? list.find((s) => s.id === localStorage.getItem(lastKey.value)) ?? list[0] ?? null;
});
watch(current, (s) => { if (s) localStorage.setItem(lastKey.value, s.id); });
const canCreate = computed(() => !!current.value && current.value.level >= 2 && !session.emergency);

function pickSpace(id: string, slug: string) {
  ui.currentSpaceId = id;
  router.push(nav.space(slug));
}
const links = computed(() => [
  { to: nav.home(), label: t('pending.title'), icon: Inbox, name: 'home' },
  { to: nav.search(), label: t('search.title'), icon: Search, name: 'search' },
  { to: nav.requestAccess(), label: t('access.requestTitle'), icon: KeyRound, name: 'request-access' },
  { to: nav.trash(), label: t('trash.title'), icon: Trash2, name: 'trash' },
]);
</script>

<template>
  <nav class="flex h-full flex-col bg-sidebar" :aria-label="t('nav.main')">
    <div class="px-3 pt-3">
      <!-- seletor de Espaço -->
      <Skeleton v-if="spaces.isLoading.value" class="h-11 w-full rounded-lg" />
      <DropdownMenu v-else-if="current">
        <DropdownMenuTrigger class="flex w-full items-center gap-2.5 rounded-lg border bg-background px-2.5 py-2 text-left shadow-xs transition hover:border-primary/30 focus-visible:ring-2 focus-visible:ring-ring">
          <SpaceIcon :icon="current.icon" :name="current.name" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold leading-tight">{{ current.name }}</span>
            <span class="block text-[11px] leading-tight text-muted-foreground">{{ t('nav.docCount', { n: current.documentCount ?? 0 }) }}</span>
          </span>
          <ChevronsUpDown class="size-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-[var(--reka-dropdown-menu-trigger-width)] min-w-60">
          <DropdownMenuLabel>{{ t('nav.spaces') }}</DropdownMenuLabel>
          <DropdownMenuItem v-for="s in spaces.data.value" :key="s.id" @select="pickSpace(s.id, s.slug)">
            <SpaceIcon :icon="s.icon" :name="s.name" size="sm" />
            <span class="flex-1 truncate">{{ s.name }}</span>
            <Check v-if="s.id === current.id" class="!text-primary" />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="router.push(nav.requestAccess())"><KeyRound />{{ t('access.requestMore') }}</DropdownMenuItem>
          <DropdownMenuItem v-if="session.isAdmin" @select="router.push(nav.admin('espacos'))"><LayoutGrid />{{ t('nav.manageSpaces') }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div v-else class="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{{ t('nav.noSpaces') }}</div>
    </div>

    <div class="mt-3 grid gap-0.5 px-3">
      <RouterLink
        v-for="l in links" :key="l.name" :to="l.to"
        :class="cn('flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] text-foreground/75 transition-colors hover:bg-accent hover:text-foreground', $route.name === l.name && 'bg-accent font-medium text-foreground')"
      >
        <component :is="l.icon" class="size-4 text-muted-foreground" />{{ l.label }}
      </RouterLink>
    </div>

    <div v-if="current" class="mt-4 flex items-center justify-between px-5 pb-1">
      <RouterLink :to="nav.space(current.slug)" class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">{{ t('nav.content') }}</RouterLink>
      <Button v-if="canCreate" variant="ghost" size="icon-xs" :aria-label="t('newDoc.title')" @click="ui.openNewDoc(current.id)"><Plus /></Button>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4 scrollbar-thin">
      <SpaceTree v-if="current" :space-id="current.id" />
    </div>

    <div v-if="session.isAdmin" class="border-t p-3">
      <RouterLink :to="nav.admin()" class="flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] text-foreground/75 transition-colors hover:bg-accent hover:text-foreground">
        <Settings class="size-4 text-muted-foreground" />{{ t('nav.admin') }}
      </RouterLink>
    </div>
  </nav>
</template>
