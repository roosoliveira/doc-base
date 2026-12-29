<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { ScrollText, Download, FileJson, FileSpreadsheet, X, Search } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import UserPicker from '@/components/access/UserPicker.vue';
import AuditTable from './audit/AuditTable.vue';
import { ACTION_PREFIXES } from './audit/actions';
import { Button, Input, FormField, Combobox, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui';
import { useApis } from '@/composables/useTenant';
import { debounce } from '@/lib/utils';
import { toast } from '@/lib/toast';
import type { AuditEvent, AuditQuery } from '@/api';

const { t } = useI18n();
const apis = useApis();
const route = useRoute();
const PAGE = 100;
const qs = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '');

const action = ref<string | null>(null);
const actionOptions = computed(() => ACTION_PREFIXES.map((p) => ({ value: p, label: p })));
const actionText = ref(qs('action'));
const actorId = ref<string | null>(qs('actorId') || null);
/** ?resourceId= permite abrir a auditoria já filtrada a partir de outras telas */
const resourceId = ref(qs('resourceId'));
const from = ref('');
const to = ref('');

const rows = ref<AuditEvent[]>([]);
const loading = ref(false);
const hasMore = ref(false);
const filters = computed<AuditQuery>(() => ({
  action: actionText.value.trim() || action.value || undefined,
  actorId: actorId.value || undefined,
  resourceId: resourceId.value.trim() || undefined,
  from: from.value ? new Date(`${from.value}T00:00:00`).toISOString() : undefined,
  to: to.value ? new Date(`${to.value}T23:59:59.999`).toISOString() : undefined,
}));
async function load(reset = true) {
  loading.value = true;
  try {
    const before = !reset && rows.value.length ? rows.value[rows.value.length - 1].id : undefined;
    const page = await apis.admin().audit({ ...filters.value, before, limit: PAGE });
    rows.value = reset ? page : [...rows.value, ...page];
    hasMore.value = page.length === PAGE;
  } catch (e) { toast.error(e); } finally { loading.value = false; }
}
const reload = debounce(() => load(true), 300);
watch(filters, () => reload(), { deep: true });
watch(apis.slug, () => load(true), { immediate: true });
const anyFilter = computed(() => !!(action.value || actionText.value || actorId.value || resourceId.value || from.value || to.value));
function clear() { action.value = null; actionText.value = ''; actorId.value = null; resourceId.value = ''; from.value = ''; to.value = ''; }
/** a exportação usa exatamente os mesmos filtros da tabela (sem paginação) */
const exportUrl = (fmt: 'csv' | 'json') => {
  const { action: a, actorId: actor, resourceId: res, from: f, to: tt } = filters.value;
  return apis.admin().auditExportUrl(fmt, { action: a, actorId: actor, resourceId: res, from: f, to: tt });
};
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.audit')" :description="t('admin.desc.audit')" :icon="ScrollText">
      <template #actions>
        <DropdownMenu>
          <DropdownMenuTrigger as-child><Button variant="outline"><Download />{{ t('admin.audit.export') }}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem as-child><a :href="exportUrl('csv')" download><FileSpreadsheet />CSV</a></DropdownMenuItem>
            <DropdownMenuItem as-child><a :href="exportUrl('json')" download><FileJson />JSON</a></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-3 rounded-xl border bg-card p-4 grid-cols-[repeat(auto-fill,minmax(170px,1fr))] items-end">
      <FormField v-slot="{ id }" :label="t('admin.audit.action')">
        <Combobox :id="id" v-model="action" :options="actionOptions" clearable :placeholder="t('admin.audit.anyAction')" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.actionText')">
        <div class="relative">
          <Search class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input :id="id" v-model="actionText" class="pl-8 font-mono text-xs" placeholder="document.published" />
        </div>
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.actor')">
        <UserPicker :id="id" v-model="actorId" clearable :placeholder="t('admin.audit.anyone')" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.resourceId')">
        <Input :id="id" v-model="resourceId" class="font-mono text-xs" placeholder="uuid" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.from')">
        <Input :id="id" v-model="from" type="date" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.audit.to')">
        <Input :id="id" v-model="to" type="date" />
      </FormField>
      <Button variant="ghost" :disabled="!anyFilter" @click="clear"><X />{{ t('admin.audit.clear') }}</Button>
    </div>

    <AuditTable :rows="rows" :loading="loading" />
    <div class="mt-3 flex items-center justify-between text-sm text-muted-foreground">
      <span>{{ t('admin.audit.count', { n: rows.length }) }}</span>
      <Button v-if="hasMore" variant="outline" size="sm" :loading="loading" @click="load(false)">{{ t('admin.audit.loadMore') }}</Button>
    </div>
  </div>
</template>
