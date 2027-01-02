<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { FolderInput } from 'lucide-vue-next';
import { Dialog, Button, Select, FormField } from '@/components/ui';
import CollectionPicker from '@/components/collections/CollectionPicker.vue';
import { useApis, useSpaces } from '@/composables/useTenant';
import { useInvalidateDoc } from '@/composables/useDocument';
import { toast } from '@/lib/toast';
import type { DocumentFull } from '@/api';

const props = defineProps<{ doc: DocumentFull }>();
const open = defineModel<boolean>('open', { default: false });
const { t } = useI18n();
const apis = useApis();
const spaces = useSpaces();
const invalidate = useInvalidateDoc();
const spaceId = ref(props.doc.spaceId);
const collectionId = ref<string | null>(props.doc.collection?.id ?? null);
watch(open, (o) => { if (o) { spaceId.value = props.doc.spaceId; collectionId.value = props.doc.collection?.id ?? null; } });
watch(spaceId, (s, old) => { if (old && s !== old) collectionId.value = null; });

const cols = useQuery({ queryKey: computed(() => ['t', apis.slug.value, 'collections', spaceId.value]), queryFn: () => apis.tenant().collections(spaceId.value), enabled: computed(() => open.value && !!spaceId.value) });
const spaceOptions = computed(() => (spaces.data.value ?? []).filter((s) => s.level >= 2).map((s) => ({ value: s.id, label: s.name })));
const saving = ref(false);

async function save() {
  saving.value = true;
  try {
    await apis.docs().update(props.doc.id, { ...(spaceId.value !== props.doc.spaceId ? { spaceId: spaceId.value } : {}), collectionId: collectionId.value });
    toast.success(t('doc.move.done'));
    invalidate(props.doc.id);
    open.value = false;
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
</script>

<template>
  <Dialog v-model:open="open" :title="t('doc.move.title')" :description="t('doc.move.desc')">
    <div class="grid gap-4">
      <FormField v-slot="{ id }" :label="t('newDoc.space')" required><Select :id="id" v-model="spaceId" :options="spaceOptions" /></FormField>
      <FormField v-slot="{ id }" :label="t('newDoc.collection')"><CollectionPicker :id="id" v-model="collectionId" :collections="cols.data.value ?? []" :null-label="t('newDoc.spaceRoot')" :search-placeholder="t('collectionPicker.search')" :empty-text="t('collectionPicker.empty')" /></FormField>
    </div>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button :loading="saving" @click="save"><FolderInput />{{ t('doc.move.submit') }}</Button>
    </template>
  </Dialog>
</template>
