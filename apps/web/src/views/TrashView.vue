<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Trash2, Undo2, Clock } from 'lucide-vue-next';
import { Card, Button, DataTable, Badge, confirm, type Column } from '@/components/ui';
import PageHeader from '@/components/layout/PageHeader.vue';
import { useApis, qk } from '@/composables/useTenant';
import { useSessionStore } from '@/stores/session';
import { formatDate, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { TrashItem } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const session = useSessionStore();
const trash = useQuery({ queryKey: computed(() => qk.trash(apis.slug.value)), queryFn: () => apis.tenant().trash() });
const columns = computed<Column<TrashItem>[]>(() => [
  { key: 'title', label: t('trash.document'), sortable: true },
  { key: 'spaceName', label: t('trash.space'), sortable: true },
  { key: 'trashedAt', label: t('trash.trashedAt'), sortable: true },
  { key: 'purgeAt', label: t('trash.purgeAt'), sortable: true },
]);
const daysLeft = (d: string) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 864e5));
const refresh = () => {
  qc.invalidateQueries({ queryKey: qk.trash(apis.slug.value) });
  qc.invalidateQueries({ queryKey: qk.trees(apis.slug.value) });
  qc.invalidateQueries({ queryKey: qk.spaces(apis.slug.value) });
};
async function restore(r: TrashItem) {
  try { await apis.docs().restore(r.id); toast.success(t('trash.restored', { title: r.title })); refresh(); } catch (e) { toast.error(e); }
}
async function purge(r: TrashItem) {
  if (!(await confirm({ title: t('trash.deleteTitle'), description: t('trash.deleteDesc', { title: r.title }), confirmText: t('trash.deleteForever'), destructive: true, typeToConfirm: r.title }))) return;
  try { await apis.docs().deleteForever(r.id); toast.success(t('trash.deleted')); refresh(); } catch (e) { toast.error(e); }
}
</script>

<template>
  <div class="mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
    <PageHeader :title="t('trash.title')" :description="t('trash.subtitle')" :icon="Trash2" />
    <Card :padded="false" class="p-0">
      <DataTable :columns="columns" :rows="trash.data.value" :loading="trash.isLoading.value" searchable class="p-4" :empty-icon="Trash2" :empty-title="t('trash.empty')" :empty-description="t('trash.emptyDesc')">
        <template #cell-title="{ row }"><span class="font-medium">{{ row.title }}</span></template>
        <template #cell-trashedAt="{ row }">{{ relativeTime(row.trashedAt) }}</template>
        <template #cell-purgeAt="{ row }">
          <Badge :variant="daysLeft(row.purgeAt) <= 5 ? 'destructive' : 'secondary'" size="sm"><Clock />{{ formatDate(row.purgeAt) }} · {{ t('trash.daysLeft', { n: daysLeft(row.purgeAt) }) }}</Badge>
        </template>
        <template #actions="{ row }">
          <div class="flex justify-end gap-1">
            <Button size="xs" variant="outline" @click="restore(row)"><Undo2 />{{ t('trash.restore') }}</Button>
            <Button v-if="session.isAdmin" size="xs" variant="destructive-outline" @click="purge(row)"><Trash2 />{{ t('trash.deleteForever') }}</Button>
          </div>
        </template>
      </DataTable>
    </Card>
  </div>
</template>
