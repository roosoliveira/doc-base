<script setup lang="ts">
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Building2, ShieldHalf, ArrowRight } from 'lucide-vue-next';
import { Card, EmptyState, Badge, Button } from '@/components/ui';
import TenantLogo from '@/components/layout/TenantLogo.vue';
import { useSessionStore } from '@/stores/session';

const { t } = useI18n();
const session = useSessionStore();
const router = useRouter();
const route = useRoute();

onMounted(() => {
  if (route.query.pick) return;
  if (session.tenants.length === 1 && !session.isSuperAdmin) router.replace({ name: 'home', params: { tenant: session.tenants[0].slug } });
});
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">{{ t('tenant.pickTitle', { name: session.user?.name?.split(' ')[0] ?? '' }) }}</h1>
    <p class="mt-1.5 text-muted-foreground">{{ t('tenant.pickSubtitle') }}</p>

    <div v-if="session.tenants.length" class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <RouterLink v-for="tn in session.tenants" :key="tn.id" :to="{ name: 'home', params: { tenant: tn.slug } }" class="group rounded-xl focus-visible:ring-2 focus-visible:ring-ring">
        <Card padded interactive class="h-full">
          <div class="flex items-start gap-3">
            <TenantLogo :slug="tn.slug" :name="tn.name" :theme="tn.theme" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-semibold">{{ tn.name }}</p>
              <p class="truncate text-xs text-muted-foreground">{{ tn.slug }}</p>
              <Badge class="mt-2" :variant="tn.role === 'member' ? 'secondary' : 'primary'" size="sm">{{ t(`roles.tenant.${tn.role}`) }}</Badge>
            </div>
            <ArrowRight class="size-4 text-muted-foreground opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
          </div>
        </Card>
      </RouterLink>
    </div>
    <Card v-else class="mt-8">
      <EmptyState :icon="Building2" :title="t('tenant.noneTitle')" :description="t('tenant.noneDesc')" />
    </Card>

    <Card v-if="session.isSuperAdmin" padded class="mt-8">
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex size-10 items-center justify-center rounded-xl bg-amber-500/15"><ShieldHalf class="size-5 text-amber-600" /></div>
        <div class="flex-1">
          <p class="font-semibold">{{ t('nav.platform') }}</p>
          <p class="text-sm text-muted-foreground">{{ t('tenant.platformDesc') }}</p>
        </div>
        <Button variant="outline" @click="router.push('/plataforma')">{{ t('tenant.openPlatform') }}<ArrowRight /></Button>
      </div>
    </Card>
  </div>
</template>
