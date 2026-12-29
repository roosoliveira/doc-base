<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useInfiniteQuery, useQuery } from '@tanstack/vue-query';
import { refDebounced } from '@vueuse/core';
import { ScrollText, RefreshCw, Search, X } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import AuditTable from '@/views/admin/audit/AuditTable.vue';
import { ACTION_PREFIXES } from '@/views/admin/audit/actions';
import { Button, Combobox, Input, FormField } from '@/components/ui';
import { platformApi } from '@/api';

const { t } = useI18n();
const PAGE = 100;
const ALL = '__all__';
const tenants = useQuery({ queryKey: ['platform', 'tenants'], queryFn: () => platformApi.tenants() });

/** ALL = todas as Empresas; 'platform' = só eventos sem Empresa; senão o id da Empresa */
const tenantId = ref<string | null>(ALL);
const tenantOptions = computed(() => [
  { value: ALL, label: t('platform.audit.allTenants'), description: t('platform.audit.allTenantsDesc') },
  { value: 'platform', label: t('platform.audit.platformOnly'), description: t('platform.audit.platformOnlyDesc') },
  ...(tenants.data.value ?? []).map((x) => ({ value: x.id, label: x.name, description: `/t/${x.slug}` })),
]);
const action = ref<string | null>(null);
const actionOptions = ACTION_PREFIXES.map((p) => ({ value: p, label: p }));
const actionText = ref('');
const actionTextDebounced = refDebounced(actionText, 300);

const filters = computed(() => ({
  tenantId: tenantId.value && tenantId.value !== ALL ? tenantId.value : undefined,
  action: actionTextDebounced.value.trim() || action.value || undefined,
}));
const q = useInfiniteQuery({
  queryKey: computed(() => ['platform', 'audit', filters.value]),
  queryFn: ({ pageParam }) => platformApi.audit({ ...filters.value, before: pageParam ?? undefined, limit: PAGE }),
  initialPageParam: null as number | null,
  getNextPageParam: (last) => last.nextBefore ?? undefined,
});
const rows = computed(() => (q.data.value?.pages ?? []).flatMap((p) => p.items));
const anyFilter = computed(() => (tenantId.value && tenantId.value !== ALL) || !!action.value || !!actionText.value);
function clear() { tenantId.value = ALL; action.value = null; actionText.value = ''; }
</script>

<template>
  <div>
    <PageHeader :title="t('platform.sections.audit')" :description="t('platform.desc.audit')" :icon="ScrollText">
      <template #actions><Button variant="outline" :loading="q.isFetching.value && !q.isFetchingNextPage.value" @click="q.refetch()"><RefreshCw />{{ t('platform.audit.refresh') }}</Button></template>
    </PageHeader>
    <div class="mb-4 grid items-end gap-3 rounded-xl border bg-card p-4 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
      <FormField v-slot="{ id }" :label="t('platform.audit.tenant')">
        <Combobox :id="id" v-model="tenantId" :options="tenantOptions" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.action')">
        <Combobox :id="id" v-model="action" :options="actionOptions" clearable :placeholder="t('admin.audit.anyAction')" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.actionText')">
        <div class="relative">
          <Search class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input :id="id" v-model="actionText" class="pl-8 font-mono text-xs" placeholder="tenant.created" />
        </div>
      </FormField>
      <Button variant="ghost" :disabled="!anyFilter" @click="clear"><X />{{ t('admin.audit.clear') }}</Button>
    </div>
    <AuditTable :rows="rows" :loading="q.isLoading.value" show-tenant />
    <div class="mt-3 flex items-center justify-between text-sm text-muted-foreground">
      <span>{{ t('admin.audit.count', { n: rows.length }) }}</span>
      <Button v-if="q.hasNextPage.value" variant="outline" size="sm" :loading="q.isFetchingNextPage.value" @click="q.fetchNextPage()">{{ t('admin.audit.loadMore') }}</Button>
    </div>
  </div>
</template>
