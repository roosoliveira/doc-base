<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { KeyRound, Check, X, MessageSquareQuote, Inbox } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, Select, Badge, Avatar, Skeleton, EmptyState, Tabs, TabsList, TabsTrigger } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { relativeTime, formatDateTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { AccessRequestRow, SpaceRole } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const view = ref<'pending' | 'all'>('pending');
const all = computed(() => view.value === 'all');
const list = useQuery({ queryKey: computed(() => qk.accessRequests(apis.slug.value, all.value)), queryFn: () => apis.admin().accessRequests(all.value) });
const roles = ref<Record<string, SpaceRole>>({});
const roleOptions = computed(() => (['reader', 'editor', 'approver'] as SpaceRole[]).map((r) => ({ value: r, label: t(`roles.space.${r}`), description: t(`roles.spaceDesc.${r}`) })));
const busy = ref<string | null>(null);
const statusVariant = (s: string) => (s === 'approved' ? 'success' : s === 'denied' ? 'destructive' : 'warning');

async function decide(r: AccessRequestRow, approve: boolean) {
  busy.value = r.id;
  try {
    const role = roles.value[r.id] ?? 'reader';
    await apis.admin().decideAccessRequest(r.id, approve, role);
    toast.success(approve ? t('admin.requests.approved', { name: r.userName, space: r.spaceName, role: t(`roles.space.${role}`) }) : t('admin.requests.denied', { name: r.userName }));
    qc.invalidateQueries({ queryKey: ['t', apis.slug.value, 'access-requests'] });
    qc.invalidateQueries({ queryKey: qk.pending(apis.slug.value) });
    qc.invalidateQueries({ queryKey: qk.access(apis.slug.value, 'space', r.spaceId) });
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.accessRequests')" :description="t('admin.desc.accessRequests')" :icon="KeyRound">
      <template #actions>
        <Tabs v-model="view">
          <TabsList>
            <TabsTrigger value="pending">{{ t('admin.requests.pending') }}</TabsTrigger>
            <TabsTrigger value="all">{{ t('admin.requests.history') }}</TabsTrigger>
          </TabsList>
        </Tabs>
      </template>
    </PageHeader>

    <div v-if="list.isLoading.value" class="grid gap-3"><Skeleton v-for="i in 3" :key="i" class="h-24" /></div>
    <Card v-else-if="!list.data.value?.length">
      <EmptyState :icon="Inbox" :title="all ? t('admin.requests.noneEver') : t('admin.requests.none')" :description="t('admin.requests.noneDesc')" />
    </Card>
    <ul v-else class="grid gap-3">
      <li v-for="r in list.data.value" :key="r.id" class="rounded-xl border bg-card p-4">
        <div class="flex flex-wrap items-start gap-3">
          <Avatar :name="r.userName" size="md" />
          <div class="min-w-0 flex-1">
            <p class="text-sm"><span class="font-medium">{{ r.userName }}</span> <span class="text-muted-foreground">({{ r.userEmail }})</span></p>
            <p class="text-sm text-muted-foreground">{{ t('admin.requests.wants') }} <span class="font-medium text-foreground">{{ r.spaceName }}</span> · <span :title="formatDateTime(r.createdAt)">{{ relativeTime(r.createdAt) }}</span></p>
            <p v-if="r.message" class="mt-2 flex gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm"><MessageSquareQuote class="mt-0.5 size-4 shrink-0 text-muted-foreground" />{{ r.message }}</p>
          </div>
          <div v-if="r.status === 'pending'" class="flex flex-wrap items-center gap-2">
            <Select :model-value="roles[r.id] ?? 'reader'" :options="roleOptions" size="sm" class="w-36" :aria-label="t('admin.requests.role')" @update:model-value="(v) => { if (v) roles[r.id] = v; }" />
            <Button size="sm" variant="success" :loading="busy === r.id" @click="decide(r, true)"><Check />{{ t('admin.requests.approve') }}</Button>
            <Button size="sm" variant="outline" :disabled="busy === r.id" @click="decide(r, false)"><X />{{ t('admin.requests.deny') }}</Button>
          </div>
          <Badge v-else :variant="statusVariant(r.status)">{{ t(`admin.requests.status.${r.status}`) }}</Badge>
        </div>
      </li>
    </ul>
  </div>
</template>
