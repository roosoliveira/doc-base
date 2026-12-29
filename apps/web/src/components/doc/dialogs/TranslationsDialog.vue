<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Languages, Trash2, Sparkles, Plus, Star } from 'lucide-vue-next';
import { Dialog, Button, Select, Checkbox, Badge, confirm } from '@/components/ui';
import { LANGUAGES } from '@docbase/shared';
import { useApis } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useInvalidateDoc } from '@/composables/useDocument';
import { toast } from '@/lib/toast';
import type { DocumentFull } from '@/api';

/** Traduções vinculadas (D25): cada idioma tem ciclo de vida próprio */
const props = defineProps<{ doc: DocumentFull }>();
const open = defineModel<boolean>('open', { default: false });
const { t } = useI18n();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const invalidate = useInvalidateDoc();
const available = computed(() => LANGUAGES.filter((l) => !props.doc.variants.some((v) => v.language === l.code)));
const lang = ref<string | null>(null);
const aiAssist = ref(true);
const adding = ref(false);
const langName = (c: string) => LANGUAGES.find((l) => l.code === c)?.name ?? c;

async function add() {
  if (!lang.value) return;
  adding.value = true;
  try {
    const r = await apis.docs().addTranslation(props.doc.id, lang.value, aiAssist.value);
    toast.success(t('doc.translations.created'), aiAssist.value ? t('doc.translations.aiWorking') : undefined);
    invalidate(props.doc.id);
    open.value = false;
    router.push(nav.edit(props.doc.slug, r.language));
  } catch (e) { toast.error(e); } finally { adding.value = false; }
}
async function remove(code: string) {
  if (!(await confirm({ title: t('doc.translations.deleteTitle', { lang: langName(code) }), description: t('doc.translations.deleteDesc'), destructive: true, confirmText: t('common.delete') }))) return;
  try {
    await apis.docs().deleteTranslation(props.doc.id, code);
    toast.success(t('doc.translations.deleted'));
    invalidate(props.doc.id);
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <Dialog v-model:open="open" :title="t('doc.translations.title')" :description="t('doc.translations.desc')">
    <ul class="divide-y rounded-xl border">
      <li v-for="v in doc.variants" :key="v.id" class="flex items-center gap-3 px-4 py-2.5">
        <Languages class="size-4 text-muted-foreground" />
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-2 text-sm font-medium">{{ langName(v.language) }}<Badge v-if="v.language === doc.defaultLanguage" variant="primary" size="sm"><Star />{{ t('doc.translations.default') }}</Badge></p>
          <p class="truncate text-xs text-muted-foreground">{{ v.title }}</p>
        </div>
        <Badge v-if="v.published" variant="outline" size="sm">v{{ v.publishedNumber }}</Badge>
        <Badge v-if="v.hasDraft" variant="warning" size="sm">{{ t('states.draft') }}</Badge>
        <Button variant="ghost" size="xs" as-child><RouterLink :to="nav.edit(doc.slug, v.language)" @click="open = false">{{ t('doc.actions.edit') }}</RouterLink></Button>
        <Button v-if="v.language !== doc.defaultLanguage" variant="ghost" size="icon-xs" :aria-label="t('common.delete')" @click="remove(v.language)"><Trash2 /></Button>
      </li>
    </ul>
    <div v-if="available.length" class="mt-5 grid gap-3 rounded-xl border border-dashed p-4">
      <p class="text-sm font-medium">{{ t('doc.translations.add') }}</p>
      <Select v-model="lang" :options="available.map((l) => ({ value: l.code, label: l.name }))" :placeholder="t('doc.translations.pickLanguage')" />
      <label class="flex cursor-pointer items-start gap-2.5 text-sm">
        <Checkbox v-model="aiAssist" class="mt-0.5" />
        <span><span class="flex items-center gap-1 font-medium"><Sparkles class="size-3.5 text-violet-500" />{{ t('doc.translations.aiAssist') }}</span><span class="text-xs text-muted-foreground">{{ t('doc.translations.aiAssistDesc') }}</span></span>
      </label>
    </div>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.close') }}</Button>
      <Button v-if="available.length" :disabled="!lang" :loading="adding" @click="add"><Plus />{{ t('doc.translations.create') }}</Button>
    </template>
  </Dialog>
</template>
