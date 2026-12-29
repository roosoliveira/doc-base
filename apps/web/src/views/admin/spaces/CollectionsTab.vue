<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Folder, Plus, Pencil, Trash2, ArrowUp, ArrowDown, ShieldCheck, GitPullRequestArrow, Settings2 } from 'lucide-vue-next';
import AccessRulesEditor from '@/components/access/AccessRulesEditor.vue';
import ApprovalPolicyEditor from './ApprovalPolicyEditor.vue';
import { Button, Input, Textarea, FormField, Dialog, EmptyState, Skeleton, confirm, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { Collection } from '@/api';

const props = defineProps<{ spaceId: string }>();
const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const key = computed(() => qk.collections(apis.slug.value, props.spaceId));
const cols = useQuery({ queryKey: key, queryFn: () => apis.tenant().collections(props.spaceId) });
const refresh = () => {
  qc.invalidateQueries({ queryKey: key.value });
  qc.invalidateQueries({ queryKey: qk.tree(apis.slug.value, props.spaceId) });
};

const open = ref(false);
const editing = ref<Collection | null>(null);
const tab = ref('general');
const name = ref('');
const description = ref('');
const saving = ref(false);
function openCreate() { editing.value = null; name.value = ''; description.value = ''; tab.value = 'general'; open.value = true; }
function openEdit(c: Collection, which = 'general') { editing.value = c; name.value = c.name; description.value = c.description ?? ''; tab.value = which; open.value = true; }

async function save() {
  if (!name.value.trim()) return;
  saving.value = true;
  try {
    const body = { name: name.value.trim(), description: description.value.trim() || null };
    if (editing.value) {
      editing.value = { ...editing.value, ...(await apis.admin().updateCollection(editing.value.id, body)) };
      toast.success(t('admin.collections.updated'));
    } else {
      const c = await apis.tenant().createCollection(props.spaceId, body);
      toast.success(t('admin.collections.created'));
      editing.value = c; // segue para permissões/política
    }
    refresh();
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
async function remove(c: Collection) {
  if (!(await confirmDelete(c))) return;
  try { await apis.admin().deleteCollection(c.id); toast.success(t('admin.collections.deleted')); refresh(); } catch (e) { toast.error(e); }
}
function confirmDelete(c: Collection) {
  return confirm({ title: t('admin.collections.deleteTitle', { name: c.name }), description: t('admin.collections.deleteDesc'), confirmText: t('common.delete'), destructive: true });
}
async function move(i: number, d: -1 | 1) {
  const list = [...(cols.data.value ?? [])];
  const j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  try {
    await Promise.all(list.map((c, idx) => (c.position !== idx + 1 ? apis.admin().updateCollection(c.id, { position: idx + 1 }) : null)));
    refresh();
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div class="grid gap-4">
    <div class="flex items-center justify-between gap-3">
      <p class="text-sm text-muted-foreground">{{ t('admin.collections.desc') }}</p>
      <Button size="sm" @click="openCreate"><Plus />{{ t('admin.collections.new') }}</Button>
    </div>
    <div v-if="cols.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 3" :key="i" class="h-14" /></div>
    <EmptyState v-else-if="!cols.data.value?.length" :icon="Folder" :title="t('admin.collections.empty')" :description="t('admin.collections.emptyDesc')" compact class="rounded-xl border border-dashed" />
    <ul v-else class="divide-y rounded-xl border bg-card">
      <li v-for="(c, i) in cols.data.value" :key="c.id" class="flex items-center gap-3 px-4 py-2.5">
        <Folder class="size-4 text-muted-foreground" />
        <button type="button" class="min-w-0 flex-1 text-left" @click="openEdit(c)">
          <p class="truncate text-sm font-medium">{{ c.name }}</p>
          <p v-if="c.description" class="truncate text-xs text-muted-foreground">{{ c.description }}</p>
        </button>
        <div class="flex shrink-0 gap-1">
          <Button size="icon-xs" variant="ghost" :disabled="i === 0" :aria-label="t('admin.common.moveUp')" @click="move(i, -1)"><ArrowUp /></Button>
          <Button size="icon-xs" variant="ghost" :disabled="i === cols.data.value.length - 1" :aria-label="t('admin.common.moveDown')" @click="move(i, 1)"><ArrowDown /></Button>
          <Button size="xs" variant="ghost" @click="openEdit(c, 'access')"><ShieldCheck />{{ t('admin.spaces.tabs.access') }}</Button>
          <Button size="xs" variant="ghost" @click="openEdit(c, 'policy')"><GitPullRequestArrow />{{ t('admin.spaces.tabs.policy') }}</Button>
          <Button size="icon-xs" variant="ghost" :aria-label="t('admin.common.edit')" @click="openEdit(c)"><Pencil /></Button>
          <Button size="icon-xs" variant="ghost" :aria-label="t('common.delete')" @click="remove(c)"><Trash2 /></Button>
        </div>
      </li>
    </ul>

    <Dialog v-model:open="open" :title="editing ? editing.name : t('admin.collections.newTitle')" :description="editing ? t('admin.collections.editDesc') : undefined" size="xl">
      <Tabs v-model="tab">
        <TabsList v-if="editing" variant="underline" class="mb-4">
          <TabsTrigger value="general" variant="underline"><Settings2 />{{ t('admin.spaces.tabs.general') }}</TabsTrigger>
          <TabsTrigger value="access" variant="underline"><ShieldCheck />{{ t('admin.spaces.tabs.access') }}</TabsTrigger>
          <TabsTrigger value="policy" variant="underline"><GitPullRequestArrow />{{ t('admin.spaces.tabs.policy') }}</TabsTrigger>
        </TabsList>
        <TabsContent value="general">
          <form class="grid gap-4" @submit.prevent="save">
            <FormField v-slot="{ id }" :label="t('admin.collections.name')" required>
              <Input :id="id" v-model="name" maxlength="120" autofocus />
            </FormField>
            <FormField v-slot="{ id }" :label="t('admin.collections.description')">
              <Textarea :id="id" v-model="description" :rows="2" maxlength="1000" />
            </FormField>
            <div class="flex justify-end gap-2">
              <Button variant="ghost" @click="open = false">{{ t('common.close') }}</Button>
              <Button type="submit" :loading="saving" :disabled="!name.trim()">{{ editing ? t('common.save') : t('admin.collections.create') }}</Button>
            </div>
          </form>
        </TabsContent>
        <TabsContent v-if="editing" value="access"><AccessRulesEditor resource-type="collection" :resource-id="editing.id" /></TabsContent>
        <TabsContent v-if="editing" value="policy"><ApprovalPolicyEditor resource-type="collection" :resource-id="editing.id" /></TabsContent>
      </Tabs>
    </Dialog>
  </div>
</template>
