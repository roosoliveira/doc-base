<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { LayoutTemplate, Plus, ArrowLeft, Archive, ArchiveRestore, Eye, Pencil, Globe2, Building2, FolderTree } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import TemplateEditor from './templates/TemplateEditor.vue';
import { Button, Badge, DataTable, Switch, Skeleton, confirm, type Column } from '@/components/ui';
import { useApis, useSpaces, useDocumentTypes, qk } from '@/composables/useTenant';
import { formatDate } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Template, TemplateInput } from '@/api';

const { t } = useI18n();
const apis = useApis();
const route = useRoute();
const router = useRouter();
const qc = useQueryClient();
const spaces = useSpaces();
const types = useDocumentTypes();
const showArchived = ref(false);
const list = useQuery({ queryKey: computed(() => qk.adminTemplates(apis.slug.value)), queryFn: () => apis.admin().templates(true) });

const own = computed(() => (list.data.value ?? []).filter((x) => x.level !== 'platform' && (showArchived.value || !x.archivedAt)));
const platform = computed(() => (list.data.value ?? []).filter((x) => x.level === 'platform' && !x.archivedAt));
const spaceName = (id: string | null) => spaces.data.value?.find((s) => s.id === id)?.name ?? '—';
const typeName = (key: string) => types.data.value?.find((x) => x.key === key)?.name ?? key;
const columns = computed<Column<Template>[]>(() => [
  { key: 'name', label: t('admin.templates.name'), sortable: true, accessor: (x) => `${x.name} ${x.description ?? ''}` },
  { key: 'documentTypeKey', label: t('admin.templates.type'), sortable: true, accessor: (x) => typeName(x.documentTypeKey) },
  { key: 'level', label: t('admin.templates.scope'), sortable: true, accessor: (x) => (x.spaceId ? spaceName(x.spaceId) : t('admin.templates.wholeTenant')) },
  { key: 'currentVersion', label: t('admin.templates.version'), align: 'right', width: '90px' },
]);
const platformColumns = computed<Column<Template>[]>(() => [
  { key: 'name', label: t('admin.templates.name'), sortable: true },
  { key: 'documentTypeKey', label: t('admin.templates.type'), accessor: (x) => typeName(x.documentTypeKey) },
  { key: 'updatedAt', label: t('admin.templates.updated') },
]);

const editId = computed(() => (typeof route.query.template === 'string' ? route.query.template : null));
const editing = computed<Template | null>(() => (editId.value && editId.value !== 'new' ? list.data.value?.find((x) => x.id === editId.value) ?? null : null));
const readonly = computed(() => editing.value?.level === 'platform');
const open = (x: Template | 'new') => router.push({ query: { template: x === 'new' ? 'new' : x.id } });
const back = () => router.push({ query: {} });

const typeOptions = computed(() => (types.data.value ?? []).map((x) => ({ value: x.key, label: x.name })));
const spaceOptions = computed(() => (spaces.data.value ?? []).filter((s) => !s.archivedAt).map((s) => ({ value: s.id, label: s.name })));
const fieldOptions = (key: string) => (types.data.value?.find((x) => x.key === key)?.fields ?? []).map((f) => ({ value: f.key, label: f.label, description: f.key }));

const saving = ref(false);
async function save(input: TemplateInput) {
  saving.value = true;
  try {
    if (editing.value) await apis.admin().updateTemplate(editing.value.id, input);
    else await apis.admin().createTemplate(input);
    toast.success(editing.value ? t('admin.templates.updatedToast') : t('admin.templates.created'));
    await qc.invalidateQueries({ queryKey: qk.adminTemplates(apis.slug.value) });
    qc.invalidateQueries({ queryKey: ['t', apis.slug.value, 'templates'] });
    back();
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
async function toggleArchive(x: Template) {
  const archived = !x.archivedAt;
  if (archived && !(await confirm({ title: t('admin.templates.archiveTitle', { name: x.name }), description: t('admin.templates.archiveDesc'), confirmText: t('admin.templates.archive') }))) return;
  try {
    await apis.admin().archiveTemplate(x.id, archived);
    toast.success(archived ? t('admin.templates.archived') : t('admin.templates.unarchived'));
    qc.invalidateQueries({ queryKey: qk.adminTemplates(apis.slug.value) });
    qc.invalidateQueries({ queryKey: ['t', apis.slug.value, 'templates'] });
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div>
    <template v-if="editId">
      <Button variant="ghost" size="sm" class="mb-3 -ml-2" @click="back"><ArrowLeft />{{ t('admin.templates.all') }}</Button>
      <PageHeader :title="editing ? editing.name : t('admin.templates.newTitle')" :description="editing ? t('admin.templates.editDesc', { n: editing.currentVersion }) : t('admin.templates.newDesc')" :icon="LayoutTemplate">
        <template v-if="editing" #meta>
          <div class="mt-2 flex gap-2">
            <Badge v-if="editing.level === 'platform'" variant="info" size="sm"><Globe2 />{{ t('admin.templates.levels.platform') }}</Badge>
            <Badge v-else-if="editing.level === 'space'" variant="secondary" size="sm"><FolderTree />{{ spaceName(editing.spaceId) }}</Badge>
            <Badge v-else variant="secondary" size="sm"><Building2 />{{ t('admin.templates.levels.tenant') }}</Badge>
            <Badge v-if="editing.archivedAt" variant="warning" size="sm">{{ t('admin.templates.archivedBadge') }}</Badge>
          </div>
        </template>
      </PageHeader>
      <div v-if="list.isLoading.value || types.isLoading.value" class="grid gap-3"><Skeleton class="h-96" /></div>
      <TemplateEditor
        v-else :template="editing" :tenant="apis.slug.value" :readonly="readonly" :saving="saving"
        :type-options="typeOptions" :space-options="spaceOptions" :field-options="fieldOptions"
        @save="save" @cancel="back"
      />
    </template>

    <template v-else>
      <PageHeader :title="t('admin.sections.templates')" :description="t('admin.desc.templates')" :icon="LayoutTemplate">
        <template #actions><Button @click="open('new')"><Plus />{{ t('admin.templates.new') }}</Button></template>
      </PageHeader>
      <div class="grid grid-cols-[minmax(0,1fr)] gap-8">
        <DataTable
          :columns="columns" :rows="own" :loading="list.isLoading.value" searchable clickable
          :empty-icon="LayoutTemplate" :empty-title="t('admin.templates.empty')" :empty-description="t('admin.templates.emptyDesc')" @row-click="open"
        >
          <template #toolbar>
            <label class="flex items-center gap-2 text-sm text-muted-foreground"><Switch v-model="showArchived" />{{ t('admin.templates.showArchived') }}</label>
          </template>
          <template #cell-name="{ row }">
            <p class="font-medium">{{ row.name }} <Badge v-if="row.archivedAt" variant="warning" size="sm">{{ t('admin.templates.archivedBadge') }}</Badge></p>
            <p v-if="row.description" class="max-w-md truncate text-xs text-muted-foreground">{{ row.description }}</p>
          </template>
          <template #cell-documentTypeKey="{ row }">{{ typeName(row.documentTypeKey) }}</template>
          <template #cell-level="{ row }">
            <Badge v-if="row.spaceId" variant="secondary" size="sm"><FolderTree />{{ spaceName(row.spaceId) }}</Badge>
            <Badge v-else variant="outline" size="sm"><Building2 />{{ t('admin.templates.wholeTenant') }}</Badge>
          </template>
          <template #cell-currentVersion="{ row }"><span class="tabular-nums text-muted-foreground">v{{ row.currentVersion }}</span></template>
          <template #actions="{ row }">
            <div class="flex justify-end gap-1">
              <Button size="icon-sm" variant="ghost" :aria-label="t('admin.common.edit')" @click="open(row)"><Pencil /></Button>
              <Button size="icon-sm" variant="ghost" :aria-label="row.archivedAt ? t('admin.templates.unarchive') : t('admin.templates.archive')" @click="toggleArchive(row)"><component :is="row.archivedAt ? ArchiveRestore : Archive" /></Button>
            </div>
          </template>
        </DataTable>

        <section>
          <h2 class="mb-1 flex items-center gap-2 text-sm font-semibold"><Globe2 class="size-4 text-muted-foreground" />{{ t('admin.templates.platformTitle') }}</h2>
          <p class="mb-3 text-xs text-muted-foreground">{{ t('admin.templates.platformDesc') }}</p>
          <DataTable :columns="platformColumns" :rows="platform" :loading="list.isLoading.value" clickable :empty-title="t('admin.templates.platformEmpty')" @row-click="open">
            <template #cell-name="{ row }"><span class="font-medium">{{ row.name }}</span></template>
            <template #cell-updatedAt="{ row }"><span class="whitespace-nowrap text-muted-foreground">{{ formatDate(row.updatedAt ?? row.createdAt) }}</span></template>
            <template #actions="{ row }"><Button size="xs" variant="ghost" @click="open(row)"><Eye />{{ t('admin.templates.view') }}</Button></template>
          </DataTable>
        </section>
      </div>
    </template>
  </div>
</template>
