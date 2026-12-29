<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Braces, Copy, Info, Lock } from 'lucide-vue-next';
import DocEditor from '@/components/editor/DocEditor.vue';
import { createContext } from '@/editor/context';
import { Card, Button, Input, Textarea, FormField, Select, Combobox, TagsInput, Badge, type Option } from '@/components/ui';
import { useSessionStore } from '@/stores/session';
import { colorFor, extractPlaceholders } from '@/lib/utils';
import type { Template, TemplateInput, Audience, Criticality, DocMetadata } from '@/api';
import type { PMNode } from '@docbase/shared';

/**
 * Formulário + editor TipTap de um Template (Empresa/Espaço ou Plataforma).
 * `typeOptions`: chaves de tipo; `fieldOptions(typeKey)`: campos customizados para "obrigatórios".
 */
const props = defineProps<{
  template: Template | null; tenant: string; readonly?: boolean; saving?: boolean;
  typeOptions: Option[]; spaceOptions?: Option[]; fieldOptions?: (typeKey: string) => Option[];
}>();
const emit = defineEmits<{ save: [input: TemplateInput]; cancel: [] }>();
const { t } = useI18n();
const session = useSessionStore();

const PLACEHOLDERS = ['nome_empresa', 'empresa', 'titulo', 'autor', 'data'] as const;
const emptyDoc = (): PMNode => ({ type: 'doc', content: [{ type: 'paragraph' }] }) as PMNode;

const name = ref('');
const description = ref('');
const typeKey = ref<string | null>(null);
const spaceId = ref<string | null>(null);
const content = ref<PMNode>(emptyDoc());
const requiredFields = ref<string[]>([]);
const tags = ref<string[]>([]);
const audience = ref<Audience | null>(null);
const criticality = ref<Criticality | null>(null);
const editorKey = ref(0);
const editorRef = ref<InstanceType<typeof DocEditor> | null>(null);

watch(() => props.template, (tp) => {
  name.value = tp?.name ?? '';
  description.value = tp?.description ?? '';
  typeKey.value = tp?.documentTypeKey ?? (props.typeOptions[0]?.value ?? null);
  spaceId.value = tp?.spaceId ?? null;
  content.value = (tp?.contentJson as PMNode) ?? emptyDoc();
  requiredFields.value = [...(tp?.requiredFields ?? [])];
  tags.value = [...(tp?.metadataDefaults?.tags ?? [])];
  audience.value = tp?.metadataDefaults?.audience ?? null;
  criticality.value = tp?.metadataDefaults?.criticality ?? null;
  editorKey.value++;
}, { immediate: true });

const typeFieldOptions = computed(() => (typeKey.value && props.fieldOptions ? props.fieldOptions(typeKey.value) : []));
watch(typeKey, () => {
  if (props.fieldOptions) requiredFields.value = requiredFields.value.filter((k) => typeFieldOptions.value.some((o) => o.value === k));
});
const used = computed(() => extractPlaceholders(content.value));
const audienceOptions = computed(() => (['internal', 'external', 'customer'] as Audience[]).map((a) => ({ value: a, label: t(`meta.audiences.${a}`) })));
const critOptions = computed(() => (['low', 'medium', 'high', 'critical'] as Criticality[]).map((c) => ({ value: c, label: t(`meta.criticalities.${c}`) })));
const context = createContext({ tenant: props.tenant });
const me = computed(() => ({ name: session.user?.name ?? '?', color: colorFor(session.user?.id ?? 'x') }));
const valid = computed(() => !!name.value.trim() && !!typeKey.value);

function insert(p: string) {
  const e = editorRef.value?.editor;
  if (e) e.chain().focus().insertContent(`{{${p}}}`).run();
  else navigator.clipboard.writeText(`{{${p}}}`);
}
function submit() {
  if (!valid.value) return;
  const metadataDefaults: DocMetadata = {};
  if (tags.value.length) metadataDefaults.tags = tags.value;
  if (audience.value) metadataDefaults.audience = audience.value;
  if (criticality.value) metadataDefaults.criticality = criticality.value;
  emit('save', {
    name: name.value.trim(), description: description.value.trim() || null, documentTypeKey: typeKey.value!, contentJson: content.value,
    metadataDefaults, requiredFields: requiredFields.value, ...(props.spaceOptions ? { spaceId: spaceId.value } : {}),
  });
}
const brace = (p: string) => `{{${p}}}`;
</script>

<template>
  <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
    <Card class="min-w-0">
      <div class="grid gap-4 border-b p-5">
        <div v-if="readonly" class="flex items-center gap-2 text-sm text-muted-foreground"><Lock class="size-4" />{{ t('admin.templates.readonlyPlatform') }}</div>
        <FormField v-slot="{ id }" :label="t('admin.templates.name')" required>
          <Input :id="id" v-model="name" maxlength="120" :disabled="readonly" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.templates.description')">
          <Textarea :id="id" v-model="description" :rows="2" maxlength="1000" :disabled="readonly" />
        </FormField>
      </div>
      <div class="min-h-[360px] px-6 py-5 md:px-10">
        <DocEditor
          :key="editorKey" ref="editorRef" :content="content" :editable="!readonly" :user="me" :context="context"
          @update="content = $event as PMNode"
        />
      </div>
    </Card>

    <div class="grid gap-4 xl:sticky xl:top-20">
      <Card :title="t('admin.templates.settings')">
        <div class="grid gap-4 px-5 pb-5 pt-4">
          <FormField v-slot="{ id }" :label="t('admin.templates.type')" required>
            <Select :id="id" v-model="typeKey" :options="typeOptions" :disabled="readonly" />
          </FormField>
          <FormField v-if="spaceOptions" v-slot="{ id }" :label="t('admin.templates.scope')" :hint="t('admin.templates.scopeHint')">
            <Select :id="id" v-model="spaceId" :options="spaceOptions" nullable :null-label="t('admin.templates.wholeTenant')" :disabled="readonly" />
          </FormField>
          <FormField v-slot="{ id }" :label="t('admin.templates.requiredFields')" :hint="t('admin.templates.requiredFieldsHint')">
            <Combobox v-if="fieldOptions" :id="id" v-model="requiredFields" multiple :options="typeFieldOptions" :disabled="readonly || !typeFieldOptions.length" :placeholder="typeFieldOptions.length ? t('admin.templates.pickFields') : t('admin.templates.noFields')" />
            <TagsInput v-else :id="id" v-model="requiredFields" :disabled="readonly" :placeholder="t('admin.templates.fieldKey')" />
          </FormField>
        </div>
      </Card>
      <Card :title="t('admin.templates.defaults')" :description="t('admin.templates.defaultsDesc')">
        <div class="grid gap-4 px-5 pb-5 pt-4">
          <FormField v-slot="{ id }" :label="t('meta.tags')">
            <TagsInput :id="id" v-model="tags" :placeholder="t('meta.tagsPlaceholder')" :disabled="readonly" />
          </FormField>
          <FormField v-slot="{ id }" :label="t('meta.audience')">
            <Select :id="id" v-model="audience" :options="audienceOptions" nullable :null-label="t('common.none')" :disabled="readonly" />
          </FormField>
          <FormField v-slot="{ id }" :label="t('meta.criticality')">
            <Select :id="id" v-model="criticality" :options="critOptions" nullable :null-label="t('common.none')" :disabled="readonly" />
          </FormField>
        </div>
      </Card>
      <Card :title="t('admin.templates.placeholders')">
        <div class="grid gap-2 px-5 pb-5 pt-3">
          <p class="flex gap-2 text-xs text-muted-foreground"><Info class="mt-0.5 size-3.5 shrink-0" />{{ t('admin.templates.placeholdersHint') }}</p>
          <ul class="grid gap-1">
            <li v-for="p in PLACEHOLDERS" :key="p" class="flex items-center gap-2">
              <code class="rounded bg-muted px-1.5 py-0.5 text-xs">{{ brace(p) }}</code>
              <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{{ t(`admin.templates.ph.${p}`) }}</span>
              <Button v-if="!readonly" size="icon-xs" variant="ghost" :aria-label="t('admin.templates.insert')" @click="insert(p)"><Braces /></Button>
              <Button v-else size="icon-xs" variant="ghost" :aria-label="t('admin.common.copy')" @click="insert(p)"><Copy /></Button>
            </li>
          </ul>
          <div v-if="used.length" class="mt-1 flex flex-wrap items-center gap-1 border-t pt-2">
            <span class="text-xs text-muted-foreground">{{ t('admin.templates.used') }}</span>
            <Badge v-for="u in used" :key="u" size="sm" :variant="PLACEHOLDERS.includes(u as never) ? 'primary' : 'warning'">{{ u }}</Badge>
          </div>
          <p v-if="used.some((u) => !PLACEHOLDERS.includes(u as never))" class="text-xs text-amber-700 dark:text-amber-400">{{ t('admin.templates.customPlaceholder') }}</p>
        </div>
      </Card>
      <div v-if="!readonly" class="flex justify-end gap-2">
        <Button variant="ghost" @click="emit('cancel')">{{ t('common.cancel') }}</Button>
        <Button :loading="saving" :disabled="!valid" @click="submit">{{ t('common.save') }}</Button>
      </div>
    </div>
  </div>
</template>
