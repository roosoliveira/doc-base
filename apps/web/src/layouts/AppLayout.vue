<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { onKeyStroke } from '@vueuse/core';
import { Siren, Building2 } from 'lucide-vue-next';
import TopBar from '@/components/layout/TopBar.vue';
import AppSidebar from '@/components/layout/AppSidebar.vue';
import CommandPalette from '@/components/layout/CommandPalette.vue';
import NewDocumentDialog from '@/components/doc/NewDocumentDialog.vue';
import { Sheet, EmptyState, Button } from '@/components/ui';
import { useSessionStore } from '@/stores/session';
import { useUiStore } from '@/stores/ui';

const session = useSessionStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();

onKeyStroke(['k', 'K'], (e) => {
  if (e.metaKey || e.ctrlKey) { e.preventDefault(); ui.commandOpen = !ui.commandOpen; }
});
onKeyStroke('/', (e) => {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
  e.preventDefault();
  ui.commandOpen = true;
});
watch(() => route.fullPath, () => { ui.sidebarOpen = false; });
const ready = computed(() => session.tenant?.slug === route.params.tenant);
</script>

<template>
  <div v-if="session.tenantError && !ready" class="flex min-h-dvh items-center justify-center p-6">
    <EmptyState :icon="Building2" :title="t('tenant.unavailable')" :description="session.tenantError">
      <Button @click="router.push({ name: 'tenant-picker', query: { pick: '1' } })">{{ t('tenant.pickAnother') }}</Button>
    </EmptyState>
  </div>
  <div v-else-if="ready" class="flex min-h-dvh flex-col">
    <div v-if="session.emergency" class="sticky top-0 z-40 flex items-center justify-center gap-2 bg-red-600 px-4 py-1.5 text-center text-sm font-medium text-white" role="alert">
      <Siren class="size-4" />{{ t('tenant.emergencyBanner') }}
    </div>
    <TopBar />
    <div class="flex min-h-0 flex-1">
      <aside class="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-[272px] shrink-0 border-r lg:block">
        <AppSidebar />
      </aside>
      <Sheet v-model:open="ui.sidebarOpen" side="left" :title="t('nav.main')"><AppSidebar /></Sheet>
      <main class="min-w-0 flex-1">
        <RouterView v-slot="{ Component }">
          <component :is="Component" :key="String($route.params.docSlug ?? '') + String($route.name)" />
        </RouterView>
      </main>
    </div>
    <CommandPalette />
    <NewDocumentDialog />
  </div>
</template>
