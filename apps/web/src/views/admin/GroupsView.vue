<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQueryClient } from '@tanstack/vue-query';
import { UsersRound, Plus, Pencil, Trash2, X, Link2 } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import UserPicker from '@/components/access/UserPicker.vue';
import { Button, Input, Textarea, FormField, Dialog, DataTable, Badge, Avatar, Skeleton, confirm, type Column } from '@/components/ui';
import { useApis, useGroups, useMembers, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { Group } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const groups = useGroups();
const members = useMembers();

const columns = computed<Column<Group>[]>(() => [
  { key: 'name', label: t('admin.groups.name'), sortable: true, accessor: (g) => `${g.name} ${g.description ?? ''}` },
  { key: 'memberCount', label: t('admin.groups.members'), sortable: true, align: 'right', width: '120px' },
]);

const open = ref(false);
const editing = ref<Group | null>(null);
const name = ref('');
const description = ref('');
const memberIds = ref<string[]>([]);
const loadingDetail = ref(false);
const saving = ref(false);
const memberOf = (id: string) => members.data.value?.find((m) => m.userId === id);

function openCreate() {
  editing.value = null; name.value = ''; description.value = ''; memberIds.value = []; open.value = true;
}
async function openEdit(g: Group) {
  editing.value = g; name.value = g.name; description.value = g.description ?? ''; memberIds.value = []; open.value = true;
  loadingDetail.value = true;
  try {
    const d = await apis.admin().group(g.id);
    memberIds.value = d.members.map((m) => m.userId);
  } catch (e) { toast.error(e); } finally { loadingDetail.value = false; }
}
const pickerValue = ref<string | null>(null);
function addMember(v: string | string[] | null | undefined) {
  if (typeof v === 'string' && !memberIds.value.includes(v)) memberIds.value.push(v);
  pickerValue.value = null;
}

async function save() {
  if (!name.value.trim()) return;
  saving.value = true;
  try {
    const body = { name: name.value.trim(), description: description.value.trim() || null };
    const g = editing.value ? await apis.admin().updateGroup(editing.value.id, body) : await apis.admin().createGroup(body);
    await apis.admin().setGroupMembers(g.id, memberIds.value);
    toast.success(editing.value ? t('admin.groups.updated') : t('admin.groups.created'));
    qc.invalidateQueries({ queryKey: qk.groups(apis.slug.value) });
    open.value = false;
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
async function remove(g: Group) {
  if (!(await confirm({ title: t('admin.groups.deleteTitle', { name: g.name }), description: t('admin.groups.deleteDesc'), confirmText: t('common.delete'), destructive: true }))) return;
  try {
    await apis.admin().deleteGroup(g.id);
    toast.success(t('admin.groups.deleted'));
    qc.invalidateQueries({ queryKey: qk.groups(apis.slug.value) });
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.groups')" :description="t('admin.desc.groups')" :icon="UsersRound">
      <template #actions><Button @click="openCreate"><Plus />{{ t('admin.groups.new') }}</Button></template>
    </PageHeader>

    <DataTable
      :columns="columns" :rows="groups.data.value" :loading="groups.isLoading.value" searchable clickable
      :empty-icon="UsersRound" :empty-title="t('admin.groups.empty')" :empty-description="t('admin.groups.emptyDesc')" @row-click="openEdit"
    >
      <template #cell-name="{ row }">
        <div class="flex items-center gap-3">
          <span class="flex size-8 items-center justify-center rounded-full bg-muted"><UsersRound class="size-4 text-muted-foreground" /></span>
          <div class="min-w-0">
            <p class="flex items-center gap-2 font-medium">{{ row.name }}<Badge v-if="row.externalId" size="sm" variant="outline"><Link2 />SCIM</Badge></p>
            <p v-if="row.description" class="truncate text-xs text-muted-foreground">{{ row.description }}</p>
          </div>
        </div>
      </template>
      <template #cell-memberCount="{ row }"><span class="tabular-nums">{{ row.memberCount }}</span></template>
      <template #actions="{ row }">
        <div class="flex justify-end gap-1">
          <Button size="icon-sm" variant="ghost" :aria-label="t('admin.common.edit')" @click="openEdit(row)"><Pencil /></Button>
          <Button size="icon-sm" variant="ghost" :aria-label="t('common.delete')" @click="remove(row)"><Trash2 /></Button>
        </div>
      </template>
    </DataTable>

    <Dialog v-model:open="open" :title="editing ? t('admin.groups.editTitle') : t('admin.groups.newTitle')" size="lg">
      <form id="group-form" class="grid gap-4" @submit.prevent="save">
        <FormField v-slot="{ id }" :label="t('admin.groups.name')" required>
          <Input :id="id" v-model="name" maxlength="80" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.groups.description')">
          <Textarea :id="id" v-model="description" :rows="2" maxlength="500" />
        </FormField>
        <div class="grid gap-2">
          <span class="text-sm font-medium">{{ t('admin.groups.members') }} <span class="text-muted-foreground">({{ memberIds.length }})</span></span>
          <UserPicker :model-value="pickerValue" :exclude="memberIds" :placeholder="t('admin.groups.addMember')" @update:model-value="addMember" />
          <div v-if="loadingDetail" class="grid gap-2"><Skeleton v-for="i in 2" :key="i" class="h-10" /></div>
          <ul v-else-if="memberIds.length" class="max-h-64 divide-y overflow-y-auto rounded-lg border">
            <li v-for="id in memberIds" :key="id" class="flex items-center gap-3 px-3 py-2">
              <Avatar :name="memberOf(id)?.name ?? id" size="xs" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm">{{ memberOf(id)?.name ?? id }}</p>
                <p class="truncate text-xs text-muted-foreground">{{ memberOf(id)?.email }}</p>
              </div>
              <Button size="icon-xs" variant="ghost" :aria-label="t('common.remove')" @click="memberIds = memberIds.filter((x) => x !== id)"><X /></Button>
            </li>
          </ul>
          <p v-else class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t('admin.groups.noMembers') }}</p>
        </div>
      </form>
      <template #footer>
        <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="group-form" :loading="saving" :disabled="!name.trim() || loadingDetail">{{ t('common.save') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
