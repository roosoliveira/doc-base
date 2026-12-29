<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AlertCircle } from 'lucide-vue-next';
import { FormField, Select, TagsInput, Input, Switch, Combobox, Separator } from '@/components/ui';
import UserPicker from '@/components/access/UserPicker.vue';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import { useApis, useDocumentTypes } from '@/composables/useTenant';
import { useInvalidateDoc } from '@/composables/useDocument';
import { AUDIENCES, CRITICALITIES } from '@docbase/shared';
import { toast } from '@/lib/toast';
import type { DocumentFull, DocMetadata, CustomField } from '@/api';

/**
 * Propriedades no editor: metadados versionados (tags, público, criticidade, campos customizados → PUT /draft)
 * e propriedades do documento (tipo, dono, revisão periódica → PATCH /documents/:id).
 */
const props = defineProps<{ doc: DocumentFull; readonly?: boolean }>();
const metadata = defineModel<DocMetadata>('metadata', { required: true });
const { t } = useI18n();
const apis = useApis();
const types = useDocumentTypes();
const invalidate = useInvalidateDoc();

const typeId = ref(props.doc.type.id);
const ownerId = ref<string | null>(props.doc.owner?.id ?? null);
const interval = ref(props.doc.reviewIntervalDays ? String(props.doc.reviewIntervalDays) : '');
watch(() => props.doc, (d) => { typeId.value = d.type.id; ownerId.value = d.owner?.id ?? null; interval.value = d.reviewIntervalDays ? String(d.reviewIntervalDays) : ''; });

const currentType = computed(() => types.data.value?.find((x) => x.id === typeId.value));
const fields = computed<CustomField[]>(() => [...(currentType.value?.fields ?? [])].sort((a, b) => a.position - b.position));
const typeOptions = computed(() => (types.data.value ?? []).map((x) => ({ value: x.id, label: x.name })));

async function patchDoc(body: Parameters<ReturnType<typeof apis.docs>['update']>[1]) {
  try { await apis.docs().update(props.doc.id, body); invalidate(props.doc.id); toast.success(t('doc.properties.saved')); } catch (e) { toast.error(e); }
}
watch(typeId, (v, old) => {
  if (!v || v === props.doc.type.id || v === old) return;
  // campos do tipo anterior deixam de valer
  const allowed = new Set((types.data.value?.find((x) => x.id === v)?.fields ?? []).map((f) => f.key));
  const custom = Object.fromEntries(Object.entries(metadata.value.custom ?? {}).filter(([k]) => allowed.has(k)));
  metadata.value = { ...metadata.value, custom };
  patchDoc({ typeId: v });
});
function setOwner(v: string | string[] | null | undefined) {
  ownerId.value = (v as string) ?? null;
  patchDoc({ ownerId: ownerId.value });
}
function commitInterval() {
  const days = interval.value ? Number(interval.value) : null;
  if (days === props.doc.reviewIntervalDays) return;
  patchDoc({ reviewIntervalDays: days });
}

const tags = computed({ get: () => metadata.value.tags ?? [], set: (v) => { metadata.value = { ...metadata.value, tags: v }; } });
const audience = computed({ get: () => metadata.value.audience ?? null, set: (v) => { metadata.value = { ...metadata.value, audience: v ?? undefined }; } });
const criticality = computed({ get: () => metadata.value.criticality ?? null, set: (v) => { metadata.value = { ...metadata.value, criticality: v ?? undefined }; } });
function getCustom(k: string) { return metadata.value.custom?.[k]; }
function setCustom(k: string, v: unknown) {
  const custom = { ...(metadata.value.custom ?? {}) };
  if (v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length)) delete custom[k];
  else custom[k] = v;
  metadata.value = { ...metadata.value, custom };
}
const missing = computed(() => fields.value.filter((f) => f.required && (getCustom(f.key) === undefined || getCustom(f.key) === '')).map((f) => f.label));
</script>

<template>
  <div class="grid gap-5">
    <FormField v-slot="{ id }" :label="t('meta.type')">
      <Select :id="id" v-model="typeId" :options="typeOptions" :disabled="readonly" />
      <p v-if="currentType?.description" class="flex items-center gap-1.5 text-xs text-muted-foreground"><DocTypeIcon :icon="currentType.icon" class="size-3" />{{ currentType.description }}</p>
    </FormField>
    <FormField v-slot="{ id }" :label="t('meta.tags')">
      <TagsInput :id="id" v-model="tags" :placeholder="t('meta.tagsPlaceholder')" :disabled="readonly" />
    </FormField>
    <div class="grid grid-cols-2 gap-3">
      <FormField v-slot="{ id }" :label="t('meta.audience')">
        <Select :id="id" v-model="audience" nullable :null-label="t('common.none')" :options="AUDIENCES.map((a) => ({ value: a, label: t(`meta.audiences.${a}`) }))" :disabled="readonly" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('meta.criticality')">
        <Select :id="id" v-model="criticality" nullable :null-label="t('common.none')" :options="CRITICALITIES.map((c) => ({ value: c, label: t(`meta.criticalities.${c}`) }))" :disabled="readonly" />
      </FormField>
    </div>

    <template v-if="fields.length">
      <Separator />
      <p class="-mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('editor.customFields', { type: currentType?.name }) }}</p>
      <div v-if="missing.length" class="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle class="size-3.5 shrink-0" />{{ t('editor.requiredMissing', { fields: missing.join(', ') }) }}
      </div>
      <template v-for="f in fields" :key="f.key">
        <FormField v-if="f.fieldType === 'boolean'" v-slot="{ id }" :label="f.label" :required="f.required" inline>
          <Switch :id="id" :model-value="!!getCustom(f.key)" :disabled="readonly" @update:model-value="(v: boolean) => setCustom(f.key, v)" />
        </FormField>
        <FormField v-else v-slot="{ id }" :label="f.label" :required="f.required">
          <Input v-if="f.fieldType === 'text'" :id="id" :model-value="(getCustom(f.key) as string) ?? ''" :disabled="readonly" @update:model-value="(v) => setCustom(f.key, v)" />
          <Input v-else-if="f.fieldType === 'number'" :id="id" type="number" :model-value="(getCustom(f.key) as number) ?? ''" :disabled="readonly" @update:model-value="(v) => setCustom(f.key, v === '' || v == null ? null : Number(v))" />
          <Input v-else-if="f.fieldType === 'date'" :id="id" type="date" :model-value="(getCustom(f.key) as string) ?? ''" :disabled="readonly" @update:model-value="(v) => setCustom(f.key, v)" />
          <Select v-else-if="f.fieldType === 'select'" :id="id" :model-value="(getCustom(f.key) as string) ?? null" nullable :null-label="t('common.none')" :options="f.options.map((o) => ({ value: o, label: o }))" :disabled="readonly" @update:model-value="(v) => setCustom(f.key, v)" />
          <Combobox v-else-if="f.fieldType === 'multiselect'" :id="id" multiple :model-value="(getCustom(f.key) as string[]) ?? []" :options="f.options.map((o) => ({ value: o, label: o }))" :disabled="readonly" @update:model-value="(v) => setCustom(f.key, v)" />
        </FormField>
      </template>
    </template>

    <Separator />
    <FormField v-slot="{ id }" :label="t('doc.owner')" :hint="t('doc.properties.ownerHint')">
      <UserPicker :id="id" :model-value="ownerId" :disabled="readonly" @update:model-value="setOwner" />
    </FormField>
    <FormField v-slot="{ id }" :label="t('doc.properties.reviewInterval')" :hint="t('doc.properties.reviewIntervalHint')">
      <div class="flex items-center gap-2">
        <Input :id="id" v-model="interval" type="number" min="1" max="3650" class="w-28" :placeholder="t('common.none')" :disabled="readonly" @blur="commitInterval" @keydown.enter.prevent="commitInterval" />
        <span class="text-sm text-muted-foreground">{{ t('common.days') }}</span>
      </div>
    </FormField>
  </div>
</template>
