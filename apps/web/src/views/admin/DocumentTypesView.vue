<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  Shapes, Plus, Pencil, Archive, ArchiveRestore, Trash2, ArrowUp, ArrowDown, Type, Hash, Calendar, List, ListChecks, ToggleLeft, Asterisk,
} from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import SpaceIconPicker from './spaces/SpaceIconPicker.vue';
import { keyify } from './spaces/slug';
import {
  Card, Button, Input, Textarea, FormField, Select, Dialog, Badge, Switch, Checkbox, TagsInput, Skeleton, EmptyState, confirm,
} from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { DocumentType, CustomField, FieldType } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const showArchived = ref(false);
const types = useQuery({ queryKey: computed(() => qk.adminTypes(apis.slug.value)), queryFn: () => apis.admin().documentTypes(true) });
const visible = computed(() => (types.data.value ?? []).filter((x) => showArchived.value || !x.archivedAt));
const selectedId = ref<string | null>(null);
watch(visible, (v) => { if (v.length && !v.some((x) => x.id === selectedId.value)) selectedId.value = v[0].id; }, { immediate: true });
const selected = computed(() => types.data.value?.find((x) => x.id === selectedId.value) ?? null);
const refresh = () => {
  qc.invalidateQueries({ queryKey: qk.adminTypes(apis.slug.value) });
  qc.invalidateQueries({ queryKey: qk.types(apis.slug.value) });
};
const setType = (d: DocumentType) => {
  qc.setQueryData<DocumentType[]>(qk.adminTypes(apis.slug.value), (old) => (old ?? []).map((x) => (x.id === d.id ? d : x)));
  qc.invalidateQueries({ queryKey: qk.types(apis.slug.value) });
};

/** A API aceita: text, number, date, select, multiselect, boolean (FIELD_TYPES em @docbase/shared) */
const FIELD_TYPES: FieldType[] = ['text', 'number', 'date', 'select', 'multiselect', 'boolean'];
const FIELD_ICONS: Record<FieldType, unknown> = { text: Type, number: Hash, date: Calendar, select: List, multiselect: ListChecks, boolean: ToggleLeft };
const fieldTypeOptions = computed(() => FIELD_TYPES.map((f) => ({ value: f, label: t(`admin.types.fieldTypes.${f}`) })));

// ───── tipo ─────
const typeOpen = ref(false);
const editingType = ref<DocumentType | null>(null);
const tKey = ref('');
const tKeyTouched = ref(false);
const tName = ref('');
const tDesc = ref('');
const tIcon = ref<string | null>(null);
const tSaving = ref(false);
const keyRe = /^[a-z0-9_]{2,40}$/;
watch(tName, (n) => { if (!editingType.value && !tKeyTouched.value) tKey.value = keyify(n); });
function openCreateType() { editingType.value = null; tKey.value = ''; tKeyTouched.value = false; tName.value = ''; tDesc.value = ''; tIcon.value = 'file-text'; typeOpen.value = true; }
function openEditType(d: DocumentType) { editingType.value = d; tKey.value = d.key; tName.value = d.name; tDesc.value = d.description ?? ''; tIcon.value = d.icon; typeOpen.value = true; }
async function saveType() {
  if (!tName.value.trim() || (!editingType.value && !keyRe.test(tKey.value))) return;
  tSaving.value = true;
  try {
    const body = { name: tName.value.trim(), description: tDesc.value.trim() || null, icon: tIcon.value };
    if (editingType.value) {
      setType(await apis.admin().updateType(editingType.value.id, body));
      toast.success(t('admin.types.updated'));
    } else {
      const d = await apis.admin().createType({ key: tKey.value, ...body });
      toast.success(t('admin.types.created'));
      refresh();
      selectedId.value = d.id;
    }
    typeOpen.value = false;
  } catch (e) { toast.error(e); } finally { tSaving.value = false; }
}
async function toggleArchive(d: DocumentType) {
  const archived = !d.archivedAt;
  if (archived && !(await confirm({ title: t('admin.types.archiveTitle', { name: d.name }), description: t('admin.types.archiveDesc'), confirmText: t('admin.types.archive') }))) return;
  try { setType(await apis.admin().updateType(d.id, { archived })); toast.success(archived ? t('admin.types.archived') : t('admin.types.unarchived')); } catch (e) { toast.error(e); }
}

// ───── campos ─────
const fieldOpen = ref(false);
const editingField = ref<CustomField | null>(null);
const fKey = ref('');
const fKeyTouched = ref(false);
const fLabel = ref('');
const fType = ref<FieldType | null>('text');
const fOptions = ref<string[]>([]);
const fRequired = ref(false);
const fSaving = ref(false);
const fieldKeyRe = /^[a-z0-9_]{1,40}$/;
const needsOptions = computed(() => fType.value === 'select' || fType.value === 'multiselect');
watch(fLabel, (n) => { if (!editingField.value && !fKeyTouched.value) fKey.value = keyify(n); });
function openCreateField() {
  editingField.value = null; fKey.value = ''; fKeyTouched.value = false; fLabel.value = ''; fType.value = 'text'; fOptions.value = []; fRequired.value = false; fieldOpen.value = true;
}
function openEditField(f: CustomField) {
  editingField.value = f; fKey.value = f.key; fLabel.value = f.label; fType.value = f.fieldType; fOptions.value = [...f.options]; fRequired.value = f.required; fieldOpen.value = true;
}
const fieldError = computed(() => {
  if (!fLabel.value.trim()) return t('admin.types.errLabel');
  if (!fieldKeyRe.test(fKey.value)) return t('admin.types.errKey');
  if (!editingField.value && selected.value?.fields.some((f) => f.key === fKey.value)) return t('admin.types.errKeyDup');
  if (needsOptions.value && !fOptions.value.length) return t('admin.types.errOptions');
  return null;
});
async function saveField() {
  const d = selected.value;
  if (!d || fieldError.value || !fType.value) return;
  fSaving.value = true;
  try {
    const position = editingField.value ? editingField.value.position : Math.max(0, ...d.fields.map((f) => f.position)) + 1;
    setType(await apis.admin().upsertField(d.id, {
      key: fKey.value, label: fLabel.value.trim(), fieldType: fType.value, options: needsOptions.value ? fOptions.value : [], required: fRequired.value, position,
    }));
    toast.success(t('admin.types.fieldSaved'));
    fieldOpen.value = false;
  } catch (e) { toast.error(e); } finally { fSaving.value = false; }
}
async function removeField(f: CustomField) {
  const d = selected.value;
  if (!d) return;
  if (!(await confirm({ title: t('admin.types.deleteFieldTitle', { name: f.label }), description: t('admin.types.deleteFieldDesc'), confirmText: t('common.delete'), destructive: true }))) return;
  try { setType(await apis.admin().deleteField(d.id, f.key)); toast.success(t('admin.types.fieldDeleted')); } catch (e) { toast.error(e); }
}
async function toggleRequired(f: CustomField) {
  const d = selected.value;
  if (!d) return;
  try { setType(await apis.admin().upsertField(d.id, { key: f.key, label: f.label, fieldType: f.fieldType, options: f.options, required: !f.required, position: f.position })); } catch (e) { toast.error(e); }
}
async function moveField(i: number, dir: -1 | 1) {
  const d = selected.value;
  if (!d) return;
  const list = [...d.fields];
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  try {
    let last: DocumentType | null = null;
    for (const [idx, f] of list.entries()) {
      if (f.position === idx + 1) continue;
      last = await apis.admin().upsertField(d.id, { key: f.key, label: f.label, fieldType: f.fieldType, options: f.options, required: f.required, position: idx + 1 });
    }
    if (last) setType(last);
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.types')" :description="t('admin.desc.types')" :icon="Shapes">
      <template #actions><Button @click="openCreateType"><Plus />{{ t('admin.types.new') }}</Button></template>
    </PageHeader>

    <div v-if="types.isLoading.value" class="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[240px_minmax(0,1fr)]"><Skeleton class="h-72" /><Skeleton class="h-72" /></div>
    <div v-else class="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
      <Card class="p-2">
        <ul class="grid gap-0.5">
          <li v-for="d in visible" :key="d.id">
            <button
              type="button" :class="['flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition hover:bg-accent', d.id === selectedId && 'bg-accent font-medium']"
              @click="selectedId = d.id"
            >
              <DocTypeIcon :icon="d.icon" class="size-4 text-muted-foreground" />
              <span class="min-w-0 flex-1 truncate">{{ d.name }}</span>
              <Badge v-if="d.archivedAt" variant="warning" size="sm">{{ t('admin.types.archivedBadge') }}</Badge>
              <span v-else class="text-xs tabular-nums text-muted-foreground">{{ d.fields.length }}</span>
            </button>
          </li>
        </ul>
        <label class="mt-2 flex items-center gap-2 border-t px-2.5 pt-2.5 pb-1 text-xs text-muted-foreground"><Switch v-model="showArchived" />{{ t('admin.types.showArchived') }}</label>
      </Card>

      <Card v-if="selected">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b p-5">
          <div class="flex min-w-0 items-start gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"><DocTypeIcon :icon="selected.icon" class="size-4.5 text-primary" /></span>
            <div class="min-w-0">
              <h2 class="flex items-center gap-2 text-base font-semibold">{{ selected.name }} <code class="rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">{{ selected.key }}</code></h2>
              <p v-if="selected.description" class="mt-0.5 text-sm text-muted-foreground">{{ selected.description }}</p>
            </div>
          </div>
          <div class="flex gap-1">
            <Button size="sm" variant="outline" @click="openEditType(selected)"><Pencil />{{ t('admin.common.edit') }}</Button>
            <Button size="sm" variant="ghost" @click="toggleArchive(selected)"><component :is="selected.archivedAt ? ArchiveRestore : Archive" />{{ selected.archivedAt ? t('admin.types.unarchive') : t('admin.types.archive') }}</Button>
          </div>
        </div>
        <div class="p-5">
          <div class="mb-3 flex items-center justify-between">
            <div>
              <h3 class="text-sm font-semibold">{{ t('admin.types.fields') }}</h3>
              <p class="text-xs text-muted-foreground">{{ t('admin.types.fieldsDesc') }}</p>
            </div>
            <Button size="sm" variant="outline" @click="openCreateField"><Plus />{{ t('admin.types.newField') }}</Button>
          </div>
          <EmptyState v-if="!selected.fields.length" compact :icon="ListChecks" :title="t('admin.types.noFields')" :description="t('admin.types.noFieldsDesc')" class="rounded-xl border border-dashed" />
          <ul v-else class="divide-y rounded-xl border">
            <li v-for="(f, i) in selected.fields" :key="f.id" class="flex items-center gap-3 px-3 py-2.5">
              <span class="flex size-7 items-center justify-center rounded-md bg-muted"><component :is="FIELD_ICONS[f.fieldType] ?? Type" class="size-3.5 text-muted-foreground" /></span>
              <button type="button" class="min-w-0 flex-1 text-left" @click="openEditField(f)">
                <p class="flex items-center gap-1.5 text-sm font-medium">{{ f.label }}<Asterisk v-if="f.required" class="size-3 text-destructive" :aria-label="t('admin.types.required')" /></p>
                <p class="truncate text-xs text-muted-foreground">
                  <code>{{ f.key }}</code> · {{ t(`admin.types.fieldTypes.${f.fieldType}`) }}<template v-if="f.options.length"> · {{ f.options.join(', ') }}</template>
                </p>
              </button>
              <label class="flex items-center gap-1.5 text-xs text-muted-foreground"><Checkbox :model-value="f.required" @update:model-value="toggleRequired(f)" />{{ t('admin.types.required') }}</label>
              <div class="flex gap-0.5">
                <Button size="icon-xs" variant="ghost" :disabled="i === 0" :aria-label="t('admin.common.moveUp')" @click="moveField(i, -1)"><ArrowUp /></Button>
                <Button size="icon-xs" variant="ghost" :disabled="i === selected.fields.length - 1" :aria-label="t('admin.common.moveDown')" @click="moveField(i, 1)"><ArrowDown /></Button>
                <Button size="icon-xs" variant="ghost" :aria-label="t('admin.common.edit')" @click="openEditField(f)"><Pencil /></Button>
                <Button size="icon-xs" variant="ghost" :aria-label="t('common.delete')" @click="removeField(f)"><Trash2 /></Button>
              </div>
            </li>
          </ul>
        </div>
      </Card>
      <Card v-else><EmptyState :icon="Shapes" :title="t('admin.types.empty')" /></Card>
    </div>

    <Dialog v-model:open="typeOpen" :title="editingType ? t('admin.types.editTitle') : t('admin.types.newTitle')" size="lg">
      <form id="type-form" class="grid gap-4" @submit.prevent="saveType">
        <div class="grid gap-4 md:grid-cols-2">
          <FormField v-slot="{ id }" :label="t('admin.types.name')" required>
            <Input :id="id" v-model="tName" maxlength="80" autofocus />
          </FormField>
          <FormField v-slot="{ id }" :label="t('admin.types.key')" :hint="editingType ? t('admin.types.keyLocked') : t('admin.types.keyHint')" :error="editingType || !tKey || keyRe.test(tKey) ? null : t('admin.types.errTypeKey')">
            <Input :id="id" v-model="tKey" maxlength="40" class="font-mono" :disabled="!!editingType" @input="tKeyTouched = true" />
          </FormField>
        </div>
        <FormField v-slot="{ id }" :label="t('admin.types.description')">
          <Textarea :id="id" v-model="tDesc" :rows="2" maxlength="500" />
        </FormField>
        <div class="grid gap-1.5">
          <span class="text-sm font-medium">{{ t('admin.spaces.icon') }}</span>
          <SpaceIconPicker v-model="tIcon" />
        </div>
      </form>
      <template #footer>
        <Button variant="ghost" @click="typeOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="type-form" :loading="tSaving" :disabled="!tName.trim() || (!editingType && !keyRe.test(tKey))">{{ t('common.save') }}</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="fieldOpen" :title="editingField ? t('admin.types.editField') : t('admin.types.newField')" :description="selected?.name">
      <form id="field-form" class="grid gap-4" @submit.prevent="saveField">
        <FormField v-slot="{ id }" :label="t('admin.types.label')" required>
          <Input :id="id" v-model="fLabel" maxlength="80" autofocus />
        </FormField>
        <div class="grid gap-4 md:grid-cols-2">
          <FormField v-slot="{ id }" :label="t('admin.types.key')" :hint="editingField ? t('admin.types.keyLocked') : t('admin.types.fieldKeyHint')">
            <Input :id="id" v-model="fKey" maxlength="40" class="font-mono" :disabled="!!editingField" @input="fKeyTouched = true" />
          </FormField>
          <FormField v-slot="{ id }" :label="t('admin.types.fieldType')">
            <Select :id="id" v-model="fType" :options="fieldTypeOptions" />
          </FormField>
        </div>
        <FormField v-if="needsOptions" v-slot="{ id }" :label="t('admin.types.options')" :hint="t('admin.types.optionsHint')" required>
          <TagsInput :id="id" v-model="fOptions" :placeholder="t('admin.types.optionsPlaceholder')" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.types.required')" :hint="t('admin.types.requiredHint')" inline>
          <Switch :id="id" v-model="fRequired" />
        </FormField>
        <p v-if="fieldError && (fLabel || fKey)" class="text-xs font-medium text-destructive">{{ fieldError }}</p>
      </form>
      <template #footer>
        <Button variant="ghost" @click="fieldOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="field-form" :loading="fSaving" :disabled="!!fieldError">{{ t('common.save') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
