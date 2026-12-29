<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { LogOut, UserRound, Building2, ShieldHalf, Languages, Check } from 'lucide-vue-next';
import { DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuPortal } from 'reka-ui';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, Avatar } from '@/components/ui';
import { useSessionStore } from '@/stores/session';
import { UI_LOCALES, setLocale } from '@/i18n';
import { meApi } from '@/api';

const session = useSessionStore();
const router = useRouter();
const { t, locale } = useI18n();

async function logout() {
  await session.signOut();
  router.push({ name: 'login' });
}
function changeLocale(code: string) {
  setLocale(code);
  meApi.update({ locale: code }).catch(() => {});
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger class="rounded-full focus-visible:ring-2 focus-visible:ring-ring" :aria-label="t('nav.userMenu')">
      <Avatar :name="session.user?.name" :src="session.user?.image" size="sm" />
    </DropdownMenuTrigger>
    <DropdownMenuContent class="w-60">
      <div class="flex items-center gap-3 px-2 py-2">
        <Avatar :name="session.user?.name" :src="session.user?.image" />
        <div class="min-w-0">
          <p class="truncate text-sm font-medium">{{ session.user?.name }}</p>
          <p class="truncate text-xs text-muted-foreground">{{ session.user?.email }}</p>
        </div>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="router.push({ name: 'profile' })"><UserRound />{{ t('nav.profile') }}</DropdownMenuItem>
      <DropdownMenuItem @select="router.push({ name: 'tenant-picker', query: { pick: '1' } })"><Building2 />{{ t('nav.switchTenant') }}</DropdownMenuItem>
      <DropdownMenuItem v-if="session.isSuperAdmin" @select="router.push('/plataforma')"><ShieldHalf />{{ t('nav.platform') }}</DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger class="flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[state=open]:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground">
          <Languages />{{ t('nav.language') }}
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent class="z-50 min-w-44 rounded-lg border bg-popover p-1 shadow-lg animate-in-fade" :side-offset="6">
            <DropdownMenuItem v-for="l in UI_LOCALES" :key="l.code" @select="changeLocale(l.code)">
              <Check :class="locale === l.code ? 'opacity-100' : 'opacity-0'" />{{ l.name }}
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="logout"><LogOut />{{ t('nav.signOut') }}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
