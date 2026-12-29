<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import {
  FolderTree, Plus, ArrowLeft, Settings2, ShieldCheck, GitPullRequestArrow, Folder, Globe, Archive, ArchiveRestore, Trash2, ExternalLink, FileText,
} from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import SpaceIcon from '@/components/layout/SpaceIcon.vue';
import AccessRulesEditor from '@/components/access/AccessRulesEditor.vue';
import ApprovalPolicyEditor from './spaces/ApprovalPolicyEditor.vue';
import CollectionsTab from './spaces/CollectionsTab.vue';
import PublicSiteTab from './spaces/PublicSiteTab.vue';
import SpaceIconPicker from './spaces/SpaceIconPicker.vue';
import {
  Card, Button, Input, Textarea, FormField, Dialog, DataTable, Badge, Switch, Skeleton, confirm, Tabs, TabsList, TabsTrigger, TabsContent, type Column,
} from '@/components/ui';
import { useApis, useSpaces, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { slugify } from '@/views/admin/spaces/slug';
import { toast } from '@/lib/toast';
import type { Space } from '@/api';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const route = useRoute();
const router = useRouter();
const qc = useQueryClient();
const spaces = useSpaces();
const showArchived = ref(false);

const rows = computed(() => (spaces.data.value ?? []).filter((s) => showArchived.value || !s.archivedAt));
const columns = computed<Column<Space>[]>(() => [
  { key: 'name', label: t('admin.spaces.name'), sortable: true, accessor: (s) => `${s.name} ${s.slug}` },
  { key: 'documentCount', label: t('admin.spaces.documents'), sortable: true, align: 'right', width: '120px' },
  { key: 'status', label: t('admin.spaces.status'), accessor: (s) => (s.archivedAt ? 'archived' : 'active') },
]);
const refresh = () => {
  qc.invalidateQueries({ queryKey: qk.spaces(apis.slug.value) });
  qc.invalidateQueries({ queryKey: qk.trees(apis.slug.value) });
};

// ───── detalhe (query ?space=<id>&tab=) ─────
const selectedId = computed(() => (typeof route.query.space === 'string' ? route.query.space : null));
const selected = computed(() => spaces.data.value?.find((s) => s.id === selectedId.value) ?? null);
const tab = computed({
  get: () => (typeof route.query.tab === 'string' ? route.query.tab : 'general'),
  set: (v: string) => router.replace({ query: { ...route.query, tab: v } }),
});
const openSpace = (s: Space) => router.push({ query: { space: s.id } });
const back = () => router.push({ query: {} });

// geral
const gName = ref('');
const gSlug = ref('');
const gDesc = ref('');
const gIcon = ref<string | null>(null);
const gSaving = ref(false);
watch(selected, (s) => {
  if (!s) return;
  gName.value = s.name; gSlug.value = s.slug; gDesc.value = s.description ?? ''; gIcon.value = s.icon;
}, { immediate: true });
const gDirty = computed(() => !!selected.value && (gName.value !== selected.value.name || gSlug.value !== selected.value.slug || gDesc.value !== (selected.value.description ?? '') || gIcon.value !== selected.value.icon));
const slugRe = /^[a-z0-9-]{1,80}$/;
async function saveGeneral() {
  const s = selected.value;
  if (!s || !gName.value.trim() || !slugRe.test(gSlug.value)) return;
  gSaving.value = true;
  try {
    await apis.admin().updateSpace(s.id, { name: gName.value.trim(), slug: gSlug.value, description: gDesc.value.trim() || null, icon: gIcon.value });
    toast.success(t('admin.spaces.saved'));
    refresh();
  } catch (e) { toast.error(e); } finally { gSaving.value = false; }
}
async function toggleArchive(s: Space) {
  const archived = !s.archivedAt;
  if (archived && !(await confirm({ title: t('admin.spaces.archiveTitle', { name: s.name }), description: t('admin.spaces.archiveDesc'), confirmText: t('admin.spaces.archive') }))) return;
  try {
    await apis.admin().archiveSpace(s.id, archived);
    toast.success(archived ? t('admin.spaces.archived') : t('admin.spaces.unarchived'));
    refresh();
  } catch (e) { toast.error(e); }
}
async function remove(s: Space) {
  if (!(await confirm({ title: t('admin.spaces.deleteTitle', { name: s.name }), description: t('admin.spaces.deleteDesc'), confirmText: t('common.delete'), destructive: true, typeToConfirm: s.slug }))) return;
  try {
    await apis.admin().deleteSpace(s.id);
    toast.success(t('admin.spaces.deleted'));
    if (selectedId.value === s.id) back();
    refresh();
  } catch (e) { toast.error(e); }
}

// criar
const createOpen = ref(false);
const cName = ref('');
const cSlug = ref('');
const cSlugTouched = ref(false);
const cDesc = ref('');
const cIcon = ref<string | null>(null);
const creating = ref(false);
watch(cName, (n) => { if (!cSlugTouched.value) cSlug.value = slugify(n); });
function openCreate() { cName.value = ''; cSlug.value = ''; cSlugTouched.value = false; cDesc.value = ''; cIcon.value = null; createOpen.value = true; }
async function create() {
  if (!cName.value.trim() || !slugRe.test(cSlug.value)) return;
  creating.value = true;
  try {
    const s = await apis.admin().createSpace({ name: cName.value.trim(), slug: cSlug.value, description: cDesc.value.trim() || null, icon: cIcon.value });
    toast.success(t('admin.spaces.created'));
    createOpen.value = false;
    refresh();
    await spaces.refetch();
    router.push({ query: { space: s.id, tab: 'access' } });
  } catch (e) { toast.error(e); } finally { creating.value = false; }
}
</script>

<template>
  <div>
    <!-- ───── detalhe ───── -->
    <template v-if="selectedId">
      <div v-if="spaces.isLoading.value" class="grid gap-3"><Skeleton class="h-16" /><Skeleton class="h-64" /></div>
      <template v-else-if="selected">
        <Button variant="ghost" size="sm" class="mb-3 -ml-2" @click="back"><ArrowLeft />{{ t('admin.spaces.all') }}</Button>
        <PageHeader :title="selected.name" :description="selected.description ?? undefined">
          <template #meta>
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="outline" size="sm">/{{ selected.slug }}</Badge>
              <Badge v-if="selected.archivedAt" variant="warning" size="sm"><Archive />{{ t('admin.spaces.archivedBadge') }}</Badge>
              <Badge v-if="selected.publicSite?.enabled" variant="success" size="sm"><Globe />{{ t('admin.site.online') }}</Badge>
              <Badge variant="secondary" size="sm"><FileText />{{ t('nav.docCount', { n: selected.documentCount ?? 0 }) }}</Badge>
            </div>
          </template>
          <template #actions>
            <Button variant="outline" size="sm" as-child><RouterLink :to="nav.space(selected.slug)"><ExternalLink />{{ t('admin.spaces.open') }}</RouterLink></Button>
          </template>
        </PageHeader>

        <Tabs v-model="tab">
          <TabsList variant="underline" class="mb-5 max-w-full overflow-x-auto scrollbar-thin">
            <TabsTrigger value="general" variant="underline"><Settings2 />{{ t('admin.spaces.tabs.general') }}</TabsTrigger>
            <TabsTrigger value="access" variant="underline"><ShieldCheck />{{ t('admin.spaces.tabs.access') }}</TabsTrigger>
            <TabsTrigger value="policy" variant="underline"><GitPullRequestArrow />{{ t('admin.spaces.tabs.policy') }}</TabsTrigger>
            <TabsTrigger value="collections" variant="underline"><Folder />{{ t('admin.spaces.tabs.collections') }}</TabsTrigger>
            <TabsTrigger value="site" variant="underline"><Globe />{{ t('admin.spaces.tabs.site') }}</TabsTrigger>
          </TabsList>

          <TabsContent value="general" class="grid gap-6">
            <Card>
              <form class="grid gap-4 p-5" @submit.prevent="saveGeneral">
                <div class="grid gap-4 md:grid-cols-2">
                  <FormField v-slot="{ id }" :label="t('admin.spaces.name')" required>
                    <Input :id="id" v-model="gName" maxlength="120" />
                  </FormField>
                  <FormField v-slot="{ id }" :label="t('admin.spaces.slug')" :hint="t('admin.spaces.slugHint')" :error="slugRe.test(gSlug) ? null : t('admin.spaces.slugError')">
                    <Input :id="id" v-model="gSlug" maxlength="80" class="font-mono" />
                  </FormField>
                </div>
                <FormField v-slot="{ id }" :label="t('admin.spaces.description')">
                  <Textarea :id="id" v-model="gDesc" :rows="2" maxlength="1000" />
                </FormField>
                <div class="grid gap-1.5">
                  <span class="flex items-center gap-2 text-sm font-medium">{{ t('admin.spaces.icon') }} <SpaceIcon :icon="gIcon" :name="gName || '?'" size="sm" /></span>
                  <SpaceIconPicker v-model="gIcon" allow-emoji />
                </div>
                <div class="flex justify-end border-t pt-4">
                  <Button type="submit" :loading="gSaving" :disabled="!gDirty || !gName.trim() || !slugRe.test(gSlug)">{{ t('common.save') }}</Button>
                </div>
              </form>
            </Card>
            <div class="grid gap-3 rounded-xl border border-red-500/25 p-5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p class="text-sm font-medium">{{ selected.archivedAt ? t('admin.spaces.unarchive') : t('admin.spaces.archive') }}</p>
                  <p class="text-xs text-muted-foreground">{{ t('admin.spaces.archiveHint') }}</p>
                </div>
                <Button variant="outline" size="sm" @click="toggleArchive(selected)"><component :is="selected.archivedAt ? ArchiveRestore : Archive" />{{ selected.archivedAt ? t('admin.spaces.unarchive') : t('admin.spaces.archive') }}</Button>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <div>
                  <p class="text-sm font-medium">{{ t('admin.spaces.delete') }}</p>
                  <p class="text-xs text-muted-foreground">{{ t('admin.spaces.deleteHint') }}</p>
                </div>
                <Button variant="destructive-outline" size="sm" @click="remove(selected)"><Trash2 />{{ t('admin.spaces.delete') }}</Button>
              </div>
            </div>
          </TabsContent>
          <TabsContent value="access"><AccessRulesEditor resource-type="space" :resource-id="selected.id" /></TabsContent>
          <TabsContent value="policy"><ApprovalPolicyEditor resource-type="space" :resource-id="selected.id" /></TabsContent>
          <TabsContent value="collections"><CollectionsTab :space-id="selected.id" /></TabsContent>
          <TabsContent value="site"><PublicSiteTab :space="selected" /></TabsContent>
        </Tabs>
      </template>
      <Card v-else class="p-8 text-center text-sm text-muted-foreground">
        {{ t('admin.spaces.notFound') }} <Button variant="link" size="sm" @click="back">{{ t('admin.spaces.all') }}</Button>
      </Card>
    </template>

    <!-- ───── lista ───── -->
    <template v-else>
      <PageHeader :title="t('admin.sections.spaces')" :description="t('admin.desc.spaces')" :icon="FolderTree">
        <template #actions><Button @click="openCreate"><Plus />{{ t('admin.spaces.new') }}</Button></template>
      </PageHeader>
      <DataTable
        :columns="columns" :rows="rows" :loading="spaces.isLoading.value" searchable clickable
        :empty-icon="FolderTree" :empty-title="t('admin.spaces.empty')" @row-click="openSpace"
      >
        <template #toolbar>
          <label class="flex items-center gap-2 text-sm text-muted-foreground"><Switch v-model="showArchived" />{{ t('admin.spaces.showArchived') }}</label>
        </template>
        <template #cell-name="{ row }">
          <div class="flex items-center gap-3">
            <SpaceIcon :icon="row.icon" :name="row.name" />
            <div class="min-w-0">
              <p class="truncate font-medium">{{ row.name }}</p>
              <p class="truncate text-xs text-muted-foreground">{{ row.description || `/${row.slug}` }}</p>
            </div>
          </div>
        </template>
        <template #cell-documentCount="{ row }"><span class="tabular-nums">{{ row.documentCount ?? 0 }}</span></template>
        <template #cell-status="{ row }">
          <div class="flex flex-wrap gap-1">
            <Badge v-if="row.archivedAt" variant="warning" size="sm"><Archive />{{ t('admin.spaces.archivedBadge') }}</Badge>
            <Badge v-else variant="success" size="sm">{{ t('admin.spaces.active') }}</Badge>
            <Badge v-if="row.publicSite?.enabled" variant="info" size="sm"><Globe />{{ t('admin.site.public') }}</Badge>
          </div>
        </template>
        <template #actions="{ row }">
          <div class="flex justify-end gap-1">
            <Button size="xs" variant="ghost" @click="router.push({ query: { space: row.id, tab: 'access' } })"><ShieldCheck />{{ t('admin.spaces.tabs.access') }}</Button>
            <Button size="icon-sm" variant="ghost" :aria-label="row.archivedAt ? t('admin.spaces.unarchive') : t('admin.spaces.archive')" @click="toggleArchive(row)"><component :is="row.archivedAt ? ArchiveRestore : Archive" /></Button>
            <Button size="icon-sm" variant="ghost" :aria-label="t('common.delete')" @click="remove(row)"><Trash2 /></Button>
          </div>
        </template>
      </DataTable>
    </template>

    <Dialog v-model:open="createOpen" :title="t('admin.spaces.newTitle')" :description="t('admin.spaces.newDesc')" size="lg">
      <form id="space-form" class="grid gap-4" @submit.prevent="create">
        <div class="grid gap-4 md:grid-cols-2">
          <FormField v-slot="{ id }" :label="t('admin.spaces.name')" required>
            <Input :id="id" v-model="cName" maxlength="120" autofocus />
          </FormField>
          <FormField v-slot="{ id }" :label="t('admin.spaces.slug')" :error="!cSlug || slugRe.test(cSlug) ? null : t('admin.spaces.slugError')">
            <Input :id="id" v-model="cSlug" maxlength="80" class="font-mono" @input="cSlugTouched = true" />
          </FormField>
        </div>
        <FormField v-slot="{ id }" :label="t('admin.spaces.description')">
          <Textarea :id="id" v-model="cDesc" :rows="2" maxlength="1000" />
        </FormField>
        <div class="grid gap-1.5">
          <span class="text-sm font-medium">{{ t('admin.spaces.icon') }}</span>
          <SpaceIconPicker v-model="cIcon" allow-emoji />
        </div>
        <p class="text-xs text-muted-foreground">{{ t('admin.spaces.newHint') }}</p>
      </form>
      <template #footer>
        <Button variant="ghost" @click="createOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="space-form" :loading="creating" :disabled="!cName.trim() || !slugRe.test(cSlug)"><Plus />{{ t('admin.spaces.create') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
