<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Dialog, Button, Select, FormField, Input } from '@/components/ui';
import UserPicker from '@/components/access/UserPicker.vue';
import { useApis, useDocumentTypes } from '@/composables/useTenant';
import { useInvalidateDoc } from '@/composables/useDocument';
import { toast } from '@/lib/toast';
import type { DocumentFull } from '@/api';

/** Propriedades do Documento (não versionadas): Dono, Tipo e intervalo de Revisão Periódica */
const props = defineProps<{ doc: DocumentFull }>();
const open = defineModel<boolean>('open', { default: false });
const { t } = useI18n();
const apis = useApis();
const types = useDocumentTypes();
const invalidate = useInvalidateDoc();
const ownerId = ref<string | null>(null);
const typeId = ref<string | null>(null);
const interval = ref<string>('');
watch(open, (o) => {
  if (!o) return;
  ownerId.value = props.doc.owner?.id ?? null;
  typeId.value = props.doc.type.id;
  interval.value = props.doc.reviewIntervalDays ? String(props.doc.reviewIntervalDays) : '';
}, { immediate: true });
const typeOptions = computed(() => (types.data.value ?? []).map((x) => ({ value: x.id, label: x.name })));
const PRESETS = [30, 90, 180, 365];
const saving = ref(false);
async function save() {
  saving.value = true;
  try {
    const days = interval.value ? Number(interval.value) : null;
    await apis.docs().update(props.doc.id, {
      ownerId: ownerId.value, reviewIntervalDays: days,
      ...(typeId.value && typeId.value !== props.doc.type.id ? { typeId: typeId.value } : {}),
    });
    toast.success(t('doc.properties.saved'));
    invalidate(props.doc.id);
    open.value = false;
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
</script>

<template>
  <Dialog v-model:open="open" :title="t('doc.properties.title')" :description="t('doc.properties.desc')">
    <div class="grid gap-4">
      <FormField v-slot="{ id }" :label="t('doc.owner')" :hint="t('doc.properties.ownerHint')"><UserPicker :id="id" v-model="ownerId" /></FormField>
      <FormField v-slot="{ id }" :label="t('meta.type')" :hint="t('doc.properties.typeHint')"><Select :id="id" v-model="typeId" :options="typeOptions" /></FormField>
      <FormField v-slot="{ id }" :label="t('doc.properties.reviewInterval')" :hint="t('doc.properties.reviewIntervalHint')">
        <div class="flex flex-wrap items-center gap-2">
          <Input :id="id" v-model="interval" type="number" min="1" max="3650" class="w-28" :placeholder="t('common.none')" />
          <span class="text-sm text-muted-foreground">{{ t('common.days') }}</span>
          <Button v-for="p in PRESETS" :key="p" size="xs" variant="outline" @click="interval = String(p)">{{ p }}</Button>
          <Button size="xs" variant="ghost" @click="interval = ''">{{ t('common.none') }}</Button>
        </div>
      </FormField>
    </div>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button :loading="saving" @click="save">{{ t('common.save') }}</Button>
    </template>
  </Dialog>
</template>
