<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Siren, ShieldHalf, Ban, Info, ScrollText } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, Badge, Skeleton, EmptyState, confirm } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useSessionStore } from '@/stores/session';
import { formatDateTime, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { EmergencyAccessEntry } from '@/api';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const qc = useQueryClient();
const session = useSessionStore();
const list = useQuery({ queryKey: computed(() => qk.emergency(apis.slug.value)), queryFn: () => apis.admin().emergencyAccess() });
const isActive = (e: EmergencyAccessEntry) => !e.revokedAt && new Date(e.expiresAt) > new Date();
const active = computed(() => (list.data.value ?? []).filter(isActive));
const past = computed(() => (list.data.value ?? []).filter((e) => !isActive(e)));

async function revoke(e: EmergencyAccessEntry) {
  if (!(await confirm({ title: t('admin.emergency.revokeTitle'), description: t('admin.emergency.revokeDesc'), confirmText: t('admin.emergency.revoke'), destructive: true }))) return;
  try {
    await apis.admin().revokeEmergency(e.id);
    toast.success(t('admin.emergency.revoked'));
    qc.invalidateQueries({ queryKey: qk.emergency(apis.slug.value) });
  } catch (err) { toast.error(err); }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.emergency')" :description="t('admin.emergency.subtitle')" :icon="Siren">
      <template #actions><Button variant="outline" size="sm" as-child><RouterLink :to="nav.admin('auditoria')"><ScrollText />{{ t('admin.emergency.seeAudit') }}</RouterLink></Button></template>
    </PageHeader>

    <div class="mb-6 flex gap-3 rounded-xl border border-sky-500/25 bg-sky-500/5 p-4 text-sm">
      <Info class="mt-0.5 size-4 shrink-0 text-sky-600" />
      <p class="text-muted-foreground">{{ t('admin.emergency.explain') }}</p>
    </div>

    <div v-if="list.isLoading.value" class="grid gap-3"><Skeleton v-for="i in 2" :key="i" class="h-20" /></div>
    <template v-else>
      <h2 class="mb-3 text-sm font-semibold">{{ t('admin.emergency.active') }}</h2>
      <Card v-if="!active.length" class="mb-8"><EmptyState compact :icon="ShieldHalf" :title="t('admin.emergency.noneActive')" /></Card>
      <ul v-else class="mb-8 grid gap-3">
        <li v-for="e in active" :key="e.id" class="flex flex-wrap items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
          <ShieldHalf class="mt-0.5 size-5 text-amber-600" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 text-sm font-medium">{{ t('admin.emergency.superAdmin') }} <code class="text-xs text-muted-foreground">{{ e.superAdminId.slice(0, 8) }}</code>
              <Badge variant="warning" size="sm">{{ t('admin.emergency.until', { when: relativeTime(e.expiresAt) }) }}</Badge>
            </p>
            <p class="mt-1 text-sm">“{{ e.reason }}”</p>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('admin.emergency.granted', { date: formatDateTime(e.createdAt) }) }} · {{ t('admin.emergency.expiresAt', { date: formatDateTime(e.expiresAt) }) }}</p>
          </div>
          <Button v-if="session.isOwner" size="sm" variant="destructive" @click="revoke(e)"><Ban />{{ t('admin.emergency.revoke') }}</Button>
          <span v-else class="text-xs text-muted-foreground">{{ t('admin.emergency.ownerOnly') }}</span>
        </li>
      </ul>

      <h2 class="mb-3 text-sm font-semibold">{{ t('admin.emergency.past') }}</h2>
      <Card v-if="!past.length"><EmptyState compact :icon="Siren" :title="t('admin.emergency.nonePast')" /></Card>
      <ul v-else class="divide-y rounded-xl border bg-card">
        <li v-for="e in past" :key="e.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <ShieldHalf class="size-4 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate">“{{ e.reason }}”</span>
          <span class="text-xs text-muted-foreground">{{ formatDateTime(e.createdAt) }}</span>
          <Badge :variant="e.revokedAt ? 'destructive' : 'secondary'" size="sm">{{ e.revokedAt ? t('admin.emergency.revokedAt', { date: formatDateTime(e.revokedAt) }) : t('admin.emergency.expired') }}</Badge>
        </li>
      </ul>
    </template>
  </div>
</template>
