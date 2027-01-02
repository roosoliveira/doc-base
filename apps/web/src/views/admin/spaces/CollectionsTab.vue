<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Folder, FolderPlus, Plus, Pencil, Trash2, ArrowUp, ArrowDown, ShieldCheck, GitPullRequestArrow, Settings2 } from 'lucide-vue-next';
import AccessRulesEditor from '@/components/access/AccessRulesEditor.vue';
import CollectionPicker from '@/components/collections/CollectionPicker.vue';
import ApprovalPolicyEditor from './ApprovalPolicyEditor.vue';
import { Button, Input, Textarea, FormField, Dialog, EmptyState, Skeleton, Tooltip, confirm, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import { buildTree, flatten, subtreeIds, subtreeHeight, MAX_COLLECTION_DEPTH } from '@/lib/collectionTree';
import type { Collection } from '@/api';

const props = defineProps<{ spaceId: string }>();
const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const key = computed(() => qk.collections(apis.slug.value, props.spaceId));
const cols = useQuery({ queryKey: key, queryFn: () => apis.tenant().collections(props.spaceId) });
// contagem de documentos por Coleção (o Admin vê todos)
const tree = useQuery({ queryKey: computed(() => qk.tree(apis.slug.value, props.spaceId)), queryFn: () => apis.tenant().tree(props.spaceId) });
const docCount = (id: string) => tree.data.value?.collections.find((c) => c.id === id)?.documents.length ?? 0;
const refresh = () => {
  qc.invalidateQueries({ queryKey: key.value });
  qc.invalidateQueries({ queryKey: qk.tree(apis.slug.value, props.spaceId) });
};

const list = computed(() => cols.data.value ?? []);
const rows = computed(() => flatten(buildTree(list.value)));
const siblings = (c: Collection) => rows.value.map((r) => r.node).filter((x) => x.parentId === c.parentId);

const open = ref(false);
const editing = ref<Collection | null>(null);
const tab = ref('general');
const name = ref('');
const description = ref('');
const parentId = ref<string | null>(null);
const saving = ref(false);
function openCreate(parent: Collection | null = null) {
  editing.value = null; name.value = ''; description.value = ''; parentId.value = parent?.id ?? null; tab.value = 'general'; open.value = true;
}
function openEdit(c: Collection, which = 'general') {
  editing.value = c; name.value = c.name; description.value = c.description ?? ''; parentId.value = c.parentId; tab.value = which; open.value = true;
}

/** Pais possíveis: fora da própria subárvore e sem estourar o limite de níveis */
const blockedParents = computed(() => {
  const height = editing.value ? subtreeHeight(list.value, editing.value.id) : 0;
  const own = editing.value ? subtreeIds(list.value, editing.value.id) : new Set<string>();
  return new Set(list.value.filter((c) => own.has(c.id) || c.depth + 1 + height > MAX_COLLECTION_DEPTH).map((c) => c.id));
});

async function save() {
  if (!name.value.trim()) return;
  saving.value = true;
  try {
    const body = { name: name.value.trim(), description: description.value.trim() || null, parentId: parentId.value };
    if (editing.value) {
      editing.value = { ...editing.value, ...(await apis.admin().updateCollection(editing.value.id, body)) };
      toast.success(t('admin.collections.updated'));
    } else {
      const c = await apis.tenant().createCollection(props.spaceId, body);
      toast.success(t('admin.collections.created'));
      editing.value = { ...c, level: 3, path: [] } as Collection; // segue para permissões/política
    }
    refresh();
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}

async function remove(c: Collection) {
  // Coleção com regras próprias não pode ser excluída: o conteúdo ficaria visível a mais gente
  try {
    const rules = await apis.tenant().accessRules('collection', c.id);
    if (rules.restricted) {
      toast.error(undefined, t('admin.collections.deleteRestricted', { name: c.name }));
      openEdit(c, 'access');
      return;
    }
  } catch (e) { toast.error(e); return; }
  const children = list.value.filter((x) => x.parentId === c.id).length;
  const docs = docCount(c.id);
  const target = c.parentId ? list.value.find((x) => x.id === c.parentId)?.name ?? '' : t('newDoc.spaceRoot');
  const ok = await confirm({
    title: t('admin.collections.deleteTitle', { name: c.name }),
    description: children || docs ? t('admin.collections.deleteDescNested', { cols: children, docs, target }) : t('admin.collections.deleteDescEmpty'),
    confirmText: t('common.delete'), destructive: true,
  });
  if (!ok) return;
  try { await apis.admin().deleteCollection(c.id); toast.success(t('admin.collections.deleted')); refresh(); } catch (e) { toast.error(e); }
}

/** Reordena entre irmãs */
async function move(c: Collection, d: -1 | 1) {
  const sibs = [...siblings(c)];
  const i = sibs.findIndex((x) => x.id === c.id);
  const j = i + d;
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  try {
    await Promise.all(sibs.map((x, idx) => (x.position !== idx + 1 ? apis.admin().updateCollection(x.id, { position: idx + 1 }) : null)));
    refresh();
  } catch (e) { toast.error(e); }
}
const isFirst = (c: Collection) => siblings(c)[0]?.id === c.id;
const isLast = (c: Collection) => siblings(c).at(-1)?.id === c.id;
const parentName = computed(() => (parentId.value ? list.value.find((x) => x.id === parentId.value)?.name : null));
</script>

<template>
  <div class="grid gap-4">
    <div class="flex items-center justify-between gap-3">
      <p class="text-sm text-muted-foreground">{{ t('admin.collections.desc', { n: MAX_COLLECTION_DEPTH }) }}</p>
      <Button size="sm" @click="openCreate()"><Plus />{{ t('admin.collections.new') }}</Button>
    </div>
    <div v-if="cols.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 3" :key="i" class="h-14" /></div>
    <EmptyState v-else-if="!list.length" :icon="Folder" :title="t('admin.collections.empty')" :description="t('admin.collections.emptyDesc')" compact class="rounded-xl border border-dashed" />
    <ul v-else class="divide-y rounded-xl border bg-card">
      <li v-for="{ node: c, level } in rows" :key="c.id" class="flex items-center gap-3 py-2.5 pr-4" :style="{ paddingLeft: `${16 + level * 20}px` }">
        <Folder class="size-4 shrink-0 text-muted-foreground" />
        <button type="button" class="min-w-0 flex-1 text-left" @click="openEdit(c)">
          <p class="truncate text-sm font-medium">{{ c.name }}</p>
          <p v-if="c.description" class="truncate text-xs text-muted-foreground">{{ c.description }}</p>
        </button>
        <div class="flex shrink-0 gap-1">
          <Button size="icon-xs" variant="ghost" :disabled="isFirst(c)" :aria-label="t('admin.common.moveUp')" @click="move(c, -1)"><ArrowUp /></Button>
          <Button size="icon-xs" variant="ghost" :disabled="isLast(c)" :aria-label="t('admin.common.moveDown')" @click="move(c, 1)"><ArrowDown /></Button>
          <Tooltip :content="c.depth >= MAX_COLLECTION_DEPTH ? t('admin.collections.maxDepth', { n: MAX_COLLECTION_DEPTH }) : t('admin.collections.newSub')">
            <Button size="icon-xs" variant="ghost" :disabled="c.depth >= MAX_COLLECTION_DEPTH" :aria-label="t('admin.collections.newSub')" @click="openCreate(c)"><FolderPlus /></Button>
          </Tooltip>
          <Button size="xs" variant="ghost" @click="openEdit(c, 'access')"><ShieldCheck />{{ t('admin.spaces.tabs.access') }}</Button>
          <Button size="xs" variant="ghost" @click="openEdit(c, 'policy')"><GitPullRequestArrow />{{ t('admin.spaces.tabs.policy') }}</Button>
          <Button size="icon-xs" variant="ghost" :aria-label="t('admin.common.edit')" @click="openEdit(c)"><Pencil /></Button>
          <Button size="icon-xs" variant="ghost" :aria-label="t('common.delete')" @click="remove(c)"><Trash2 /></Button>
        </div>
      </li>
    </ul>

    <Dialog
      v-model:open="open"
      :title="editing ? editing.name : parentName ? t('admin.collections.newSubTitle', { name: parentName }) : t('admin.collections.newTitle')"
      :description="editing ? t('admin.collections.editDesc') : undefined" size="xl"
    >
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
            <FormField v-slot="{ id }" :label="t('admin.collections.parent')" :hint="t('admin.collections.parentHint', { n: MAX_COLLECTION_DEPTH })">
              <CollectionPicker
                :id="id" v-model="parentId" :collections="list" :min-level="0" :exclude="blockedParents"
                :null-label="t('newDoc.spaceRoot')" :search-placeholder="t('collectionPicker.search')" :empty-text="t('collectionPicker.empty')"
              />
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
