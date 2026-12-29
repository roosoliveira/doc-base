<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Check, ChevronsUpDown, Settings } from 'lucide-vue-next';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui';
import TenantLogo from './TenantLogo.vue';
import { useSessionStore } from '@/stores/session';

const session = useSessionStore();
const router = useRouter();
const { t } = useI18n();

function go(slug: string) {
  if (slug === session.tenant?.slug) return;
  router.push({ name: 'home', params: { tenant: slug } });
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger class="group flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" :aria-label="t('nav.switchTenant')">
      <TenantLogo v-if="session.tenant" :slug="session.tenant.slug" :name="session.tenant.name" :theme="session.tenant.theme" />
      <span class="min-w-0 hidden sm:block">
        <span class="block truncate text-sm font-semibold leading-tight">{{ session.tenant?.name }}</span>
        <span class="block truncate text-[11px] text-muted-foreground leading-tight">{{ t(`roles.tenant.${session.myRole ?? 'member'}`) }}</span>
      </span>
      <ChevronsUpDown class="size-3.5 shrink-0 text-muted-foreground" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="w-64">
      <DropdownMenuLabel>{{ t('nav.tenants') }}</DropdownMenuLabel>
      <DropdownMenuItem v-for="tn in session.tenants" :key="tn.id" @select="go(tn.slug)">
        <TenantLogo :slug="tn.slug" :name="tn.name" :theme="tn.theme" size="sm" />
        <span class="min-w-0 flex-1 truncate">{{ tn.name }}</span>
        <Check v-if="tn.slug === session.tenant?.slug" class="!text-primary" />
      </DropdownMenuItem>
      <template v-if="session.isAdmin">
        <DropdownMenuSeparator />
        <DropdownMenuItem @select="router.push({ name: 'admin-empresa', params: { tenant: session.slug } })"><Settings />{{ t('nav.admin') }}</DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
