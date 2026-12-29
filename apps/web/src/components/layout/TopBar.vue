<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Menu, Search, Inbox } from 'lucide-vue-next';
import { Button, Kbd, Tooltip } from '@/components/ui';
import TenantSwitcher from './TenantSwitcher.vue';
import ThemeToggle from './ThemeToggle.vue';
import UserMenu from './UserMenu.vue';
import { useUiStore } from '@/stores/ui';
import { usePending } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';

const ui = useUiStore();
const { t } = useI18n();
const nav = useTenantNav();
const pending = usePending();
const count = computed(() => {
  const c = pending.data.value?.counts;
  return c ? c.reviews + c.overdue + c.suggestions + c.mentions + c.accessRequests : 0;
});
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
</script>

<template>
  <header class="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 md:px-4">
    <Button variant="ghost" size="icon-sm" class="lg:hidden" :aria-label="t('nav.openMenu')" @click="ui.sidebarOpen = true"><Menu /></Button>
    <TenantSwitcher />
    <div class="flex flex-1 justify-center px-2">
      <button
        type="button"
        class="group flex h-9 w-full max-w-md items-center gap-2 rounded-lg border bg-muted/50 px-3 text-sm text-muted-foreground shadow-xs transition hover:border-primary/30 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('search.open')"
        @click="ui.commandOpen = true"
      >
        <Search class="size-4" />
        <span class="flex-1 truncate text-left">{{ t('search.placeholder') }}</span>
        <Kbd class="hidden sm:inline-flex">{{ isMac ? '⌘' : 'Ctrl' }} K</Kbd>
      </button>
    </div>
    <div class="flex items-center gap-1">
      <Tooltip :content="t('pending.title')" side="bottom">
        <Button as-child variant="ghost" size="icon-sm" class="relative">
          <RouterLink :to="nav.home()" :aria-label="t('pending.badge', { n: count })">
            <Inbox />
            <span v-if="count" class="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground ring-2 ring-background">{{ count > 99 ? '99+' : count }}</span>
          </RouterLink>
        </Button>
      </Tooltip>
      <ThemeToggle />
      <UserMenu />
    </div>
  </header>
</template>
