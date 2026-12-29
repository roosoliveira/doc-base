<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { LayoutTemplate, Plus, ArrowLeft, Pencil, Info, Archive, ArchiveRestore } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import TemplateEditor from '@/views/admin/templates/TemplateEditor.vue';
import { Button, Badge, DataTable, Skeleton, Switch, confirm, type Column } from '@/components/ui';
import { platformApi, type Template, type TemplateInput } from '@/api';
import { formatDate } from '@/lib/format';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const qc = useQueryClient();
const KEY = ['platform', 'templates'];
const list = useQuery({ queryKey: KEY, queryFn: () => platformApi.templates(true) });
const showArchived = ref(false);
const rows = computed(() => (list.data.value ?? []).filter((x) => showArchived.value || !x.archivedAt));

/** Catálogo padrão copiado para cada Empresa (DEFAULT_DOCUMENT_TYPES em @docbase/shared) */
const DEFAULT_TYPES: Record<string, string> = {
  procedure: 'Procedimento', tone_of_voice: 'Tom de voz', code_of_ethics: 'Código de ética', faq: 'FAQ', policy: 'Política', glossary: 'Glossário',
};
const typeOptions = computed(() => {
  const keys = new Set([...Object.keys(DEFAULT_TYPES), ...(list.data.value ?? []).map((x) => x.documentTypeKey)]);
  return [...keys].map((k) => ({ value: k, label: DEFAULT_TYPES[k] ?? k, description: k }));
});
const columns = computed<Column<Template>[]>(() => [
  { key: 'name', label: t('admin.templates.name'), sortable: true, accessor: (x) => `${x.name} ${x.description ?? ''}` },
  { key: 'documentTypeKey', label: t('admin.templates.type'), sortable: true, accessor: (x) => DEFAULT_TYPES[x.documentTypeKey] ?? x.documentTypeKey },
  { key: 'currentVersion', label: t('admin.templates.version'), align: 'right', width: '90px' },
  { key: 'updatedAt', label: t('admin.templates.updated'), sortable: true },
]);

const editing = ref<Template | 'new' | null>(null);
const current = computed(() => (editing.value && editing.value !== 'new' ? editing.value : null));
const saving = ref(false);
async function save(input: TemplateInput) {
  saving.value = true;
  try {
    if (current.value) await platformApi.updateTemplate(current.value.id, input);
    else await platformApi.createTemplate(input);
    toast.success(current.value ? t('admin.templates.updatedToast') : t('admin.templates.created'));
    await qc.invalidateQueries({ queryKey: KEY });
    editing.value = null;
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
async function toggleArchive(x: Template) {
  const archived = !x.archivedAt;
  if (archived && !(await confirm({ title: t('admin.templates.archiveTitle', { name: x.name }), description: t('platform.templates.archiveDesc'), confirmText: t('admin.templates.archive') }))) return;
  try {
    await platformApi.archiveTemplate(x.id, archived);
    toast.success(archived ? t('admin.templates.archived') : t('admin.templates.unarchived'));
    await qc.invalidateQueries({ queryKey: KEY });
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div>
    <template v-if="editing">
      <Button variant="ghost" size="sm" class="mb-3 -ml-2" @click="editing = null"><ArrowLeft />{{ t('admin.templates.all') }}</Button>
      <PageHeader :title="current ? current.name : t('admin.templates.newTitle')" :description="current ? t('admin.templates.editDesc', { n: current.currentVersion }) : t('platform.templates.newDesc')" :icon="LayoutTemplate" />
      <p class="mb-4 flex gap-2 text-xs text-muted-foreground"><Info class="size-3.5 shrink-0" />{{ t('platform.templates.noImages') }}</p>
      <TemplateEditor :template="current" tenant="" :saving="saving" :type-options="typeOptions" @save="save" @cancel="editing = null" />
    </template>
    <template v-else>
      <PageHeader :title="t('platform.sections.templates')" :description="t('platform.desc.templates')" :icon="LayoutTemplate">
        <template #actions><Button @click="editing = 'new'"><Plus />{{ t('admin.templates.new') }}</Button></template>
      </PageHeader>
      <div v-if="list.isLoading.value"><Skeleton class="h-48" /></div>
      <DataTable v-else :columns="columns" :rows="rows" searchable clickable :empty-icon="LayoutTemplate" :empty-title="t('admin.templates.platformEmpty')" @row-click="editing = $event">
        <template #toolbar>
          <label class="flex items-center gap-2 text-sm text-muted-foreground"><Switch v-model="showArchived" />{{ t('admin.templates.showArchived') }}</label>
        </template>
        <template #cell-name="{ row }">
          <p class="font-medium">{{ row.name }} <Badge v-if="row.archivedAt" variant="warning" size="sm">{{ t('admin.templates.archivedBadge') }}</Badge></p>
          <p v-if="row.description" class="max-w-md truncate text-xs text-muted-foreground">{{ row.description }}</p>
        </template>
        <template #cell-currentVersion="{ row }"><span class="tabular-nums text-muted-foreground">v{{ row.currentVersion }}</span></template>
        <template #cell-updatedAt="{ row }"><span class="whitespace-nowrap text-muted-foreground">{{ formatDate(row.updatedAt ?? row.createdAt) }}</span></template>
        <template #actions="{ row }">
          <div class="flex justify-end gap-1">
            <Button size="icon-sm" variant="ghost" :aria-label="t('admin.common.edit')" @click="editing = row"><Pencil /></Button>
            <Button size="icon-sm" variant="ghost" :aria-label="row.archivedAt ? t('admin.templates.unarchive') : t('admin.templates.archive')" :title="row.archivedAt ? t('admin.templates.unarchive') : t('admin.templates.archive')" @click="toggleArchive(row)"><component :is="row.archivedAt ? ArchiveRestore : Archive" /></Button>
          </div>
        </template>
      </DataTable>
    </template>
  </div>
</template>
