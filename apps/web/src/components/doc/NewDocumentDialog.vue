<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { FilePlus2, LayoutTemplate, Globe2, Building2, FolderTree, FileText, Check, Braces } from 'lucide-vue-next';
import { Dialog, Button, Input, Select, FormField, Skeleton } from '@/components/ui';
import CollectionPicker from '@/components/collections/CollectionPicker.vue';
import DocTypeIcon from './DocTypeIcon.vue';
import { useApis, useSpaces, useDocumentTypes } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useInvalidateDoc } from '@/composables/useDocument';
import { useUiStore } from '@/stores/ui';
import { extractPlaceholders, cn } from '@/lib/utils';
import { toast } from '@/lib/toast';
import type { Template } from '@/api';

/** Novo Documento: Espaço, Coleção, Tipo, Template (3 níveis) com Placeholders, título (D22) */
const { t } = useI18n();
const ui = useUiStore();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const spaces = useSpaces();
const types = useDocumentTypes();
const invalidate = useInvalidateDoc();

const open = computed({ get: () => ui.newDoc.open, set: (v) => { ui.newDoc = { ...ui.newDoc, open: v }; } });
const spaceId = ref<string | null>(null);
const collectionId = ref<string | null>(null);
const typeId = ref<string | null>(null);
const templateId = ref<string | null>(null);
const title = ref('');
const placeholders = ref<Record<string, string>>({});
const creating = ref(false);

const editableSpaces = computed(() => (spaces.data.value ?? []).filter((s) => s.level >= 2));
watch(open, (o) => {
  if (!o) return;
  spaceId.value = ui.newDoc.spaceId ?? ui.currentSpaceId ?? editableSpaces.value[0]?.id ?? null;
  if (spaceId.value && !editableSpaces.value.some((s) => s.id === spaceId.value)) spaceId.value = editableSpaces.value[0]?.id ?? null;
  collectionId.value = ui.newDoc.collectionId ?? null;
  templateId.value = null;
  typeId.value = types.data.value?.[0]?.id ?? null;
  title.value = '';
  placeholders.value = {};
});
watch(spaceId, (s, old) => { if (old && s !== old) { collectionId.value = null; templateId.value = null; } });

const cols = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'collections', spaceId.value]),
  queryFn: () => apis.tenant().collections(spaceId.value!),
  enabled: computed(() => open.value && !!spaceId.value),
});
const templates = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'templates', spaceId.value]),
  queryFn: () => apis.tenant().templates(spaceId.value ?? undefined),
  enabled: computed(() => open.value && !!spaceId.value),
});
const LEVELS = [
  { key: 'space', icon: FolderTree },
  { key: 'tenant', icon: Building2 },
  { key: 'platform', icon: Globe2 },
] as const;
const grouped = computed(() => LEVELS.map((l) => ({ ...l, items: (templates.data.value ?? []).filter((x) => x.level === l.key && !x.archivedAt) })).filter((g) => g.items.length));
const selectedTemplate = computed<Template | undefined>(() => templates.data.value?.find((x) => x.id === templateId.value));
const typeByKey = (k: string) => types.data.value?.find((x) => x.key === k);
watch(selectedTemplate, (tpl) => {
  if (!tpl) return;
  const ty = typeByKey(tpl.documentTypeKey);
  if (ty) typeId.value = ty.id;
  placeholders.value = Object.fromEntries(userPlaceholders.value.map((k) => [k, placeholders.value[k] ?? '']));
});
const AUTO = new Set(['nome_empresa', 'empresa', 'titulo', 'data', 'autor']);
const userPlaceholders = computed(() => (selectedTemplate.value ? extractPlaceholders(selectedTemplate.value.contentJson).filter((k) => !AUTO.has(k)) : []));
const humanize = (k: string) => k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const spaceOptions = computed(() => editableSpaces.value.map((s) => ({ value: s.id, label: s.name })));
const typeOptions = computed(() => (types.data.value ?? []).map((x) => ({ value: x.id, label: x.name })));
const canCreate = computed(() => !!spaceId.value && !!typeId.value && !!title.value.trim());

async function create() {
  if (!canCreate.value) return;
  creating.value = true;
  try {
    const filled = Object.fromEntries(Object.entries(placeholders.value).filter(([, v]) => v.trim()));
    const r = await apis.docs().create({
      spaceId: spaceId.value!, collectionId: collectionId.value, typeId: typeId.value!, title: title.value.trim(),
      ...(templateId.value ? { templateId: templateId.value, placeholders: filled } : {}),
    });
    invalidate();
    const created = await apis.docs().get(r.id, r.language);
    open.value = false;
    toast.success(t('newDoc.created'));
    router.push(nav.edit(created.slug));
  } catch (e) { toast.error(e); } finally { creating.value = false; }
}
</script>

<template>
  <Dialog v-model:open="open" size="xl" :title="t('newDoc.title')" :description="t('newDoc.desc')">
    <form id="new-doc-form" class="grid gap-6" @submit.prevent="create">
      <div class="grid gap-4 sm:grid-cols-2">
        <FormField v-slot="{ id }" :label="t('newDoc.space')" required>
          <Select :id="id" v-model="spaceId" :options="spaceOptions" :placeholder="t('newDoc.pickSpace')" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('newDoc.collection')">
          <CollectionPicker :id="id" v-model="collectionId" :collections="cols.data.value ?? []" :null-label="t('newDoc.spaceRoot')" :disabled="!spaceId" :search-placeholder="t('collectionPicker.search')" :empty-text="t('collectionPicker.empty')" />
        </FormField>
      </div>

      <section>
        <p class="mb-2 flex items-center gap-2 text-sm font-medium"><LayoutTemplate class="size-4 text-muted-foreground" />{{ t('newDoc.template') }}</p>
        <div v-if="templates.isLoading.value" class="grid gap-3 sm:grid-cols-3"><Skeleton v-for="i in 3" :key="i" class="h-24 rounded-xl" /></div>
        <div v-else class="grid max-h-[34vh] gap-4 overflow-y-auto pr-1 scrollbar-thin">
          <div class="grid gap-3 sm:grid-cols-3">
            <button
              type="button" :class="cn('flex flex-col items-start gap-2 rounded-xl border bg-card p-3.5 text-left transition hover:border-primary/40', !templateId && 'border-primary ring-2 ring-primary/20')"
              @click="templateId = null"
            >
              <span class="flex w-full items-center justify-between"><FileText class="size-5 text-muted-foreground" /><Check v-if="!templateId" class="size-4 text-primary" /></span>
              <span class="text-sm font-medium">{{ t('newDoc.blank') }}</span>
              <span class="text-xs text-muted-foreground">{{ t('newDoc.blankDesc') }}</span>
            </button>
          </div>
          <div v-for="g in grouped" :key="g.key">
            <p class="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><component :is="g.icon" class="size-3.5" />{{ t(`newDoc.levels.${g.key}`) }}</p>
            <div class="grid gap-3 sm:grid-cols-3">
              <button
                v-for="tpl in g.items" :key="tpl.id" type="button"
                :class="cn('flex flex-col items-start gap-2 rounded-xl border bg-card p-3.5 text-left transition hover:border-primary/40', templateId === tpl.id && 'border-primary ring-2 ring-primary/20')"
                @click="templateId = tpl.id"
              >
                <span class="flex w-full items-center justify-between">
                  <span class="flex size-8 items-center justify-center rounded-lg bg-primary-soft"><DocTypeIcon :icon="typeByKey(tpl.documentTypeKey)?.icon" class="text-primary" /></span>
                  <Check v-if="templateId === tpl.id" class="size-4 text-primary" />
                </span>
                <span class="line-clamp-1 text-sm font-medium">{{ tpl.name }}</span>
                <span class="line-clamp-2 text-xs text-muted-foreground">{{ tpl.description || typeByKey(tpl.documentTypeKey)?.name }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="grid gap-4 sm:grid-cols-[1fr_220px]">
        <FormField v-slot="{ id }" :label="t('newDoc.docTitle')" required>
          <Input :id="id" v-model="title" :placeholder="t('newDoc.titlePlaceholder')" maxlength="200" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('meta.type')" required :hint="selectedTemplate ? t('newDoc.typeFromTemplate') : undefined">
          <Select :id="id" v-model="typeId" :options="typeOptions" :disabled="!!selectedTemplate" />
        </FormField>
      </div>

      <section v-if="userPlaceholders.length" class="rounded-xl border border-dashed p-4">
        <p class="mb-3 flex items-center gap-2 text-sm font-medium"><Braces class="size-4 text-muted-foreground" />{{ t('newDoc.placeholders') }}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <FormField v-for="k in userPlaceholders" :key="k" v-slot="{ id }" :label="humanize(k)" :hint="`{{${k}}}`">
            <Input :id="id" v-model="placeholders[k]" />
          </FormField>
        </div>
      </section>
    </form>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="new-doc-form" :disabled="!canCreate" :loading="creating"><FilePlus2 />{{ t('newDoc.create') }}</Button>
    </template>
  </Dialog>
</template>
