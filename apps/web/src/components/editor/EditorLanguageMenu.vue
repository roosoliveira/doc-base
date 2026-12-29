<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Languages, Check, Plus, ChevronDown, Copy, Sparkles, FilePlus2, Star } from 'lucide-vue-next';
import {
  Button, Badge, Dialog, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui';
import { LANGUAGES } from '@docbase/shared';
import type { PMNode } from '@docbase/shared';
import { useApis } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useInvalidateDoc } from '@/composables/useDocument';
import { useSessionStore } from '@/stores/session';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import type { DocumentFull } from '@/api';

/**
 * Seletor de idioma do editor: troca entre as Traduções existentes e cria uma nova (D25)
 * para um idioma habilitado na Empresa, opcionalmente copiando o conteúdo atual ou traduzindo com IA.
 */
const props = defineProps<{
  doc: DocumentFull;
  language: string;
  /** conteúdo e título atuais do editor (para "copiar conteúdo atual") */
  snapshot: () => { title: string; content: PMNode | null };
  /** chamado antes de trocar de idioma (salva pendências) */
  beforeSwitch?: () => Promise<void> | void;
}>();
const { t } = useI18n();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const session = useSessionStore();
const invalidate = useInvalidateDoc();

const enabled = computed(() => session.tenant?.languages ?? LANGUAGES.map((l) => ({ code: l.code, name: l.name })));
const langName = (c: string) => enabled.value.find((l) => l.code === c)?.name ?? LANGUAGES.find((l) => l.code === c)?.name ?? c;
const missing = computed(() => enabled.value.filter((l) => !props.doc.variants.some((v) => v.language === l.code)));

async function switchTo(code: string) {
  if (code === props.language) return;
  await props.beforeSwitch?.();
  router.push(nav.edit(props.doc.slug, code));
}

type Prefill = 'copy' | 'ai' | 'empty';
const addOpen = ref(false);
const target = ref<string | null>(null);
const prefill = ref<Prefill>('copy');
const adding = ref(false);
const canAi = computed(() => !!props.doc.published);
const prefillOptions = computed(() => [
  { value: 'copy' as const, icon: Copy, label: t('editor.translation.copy'), desc: t('editor.translation.copyDesc', { lang: langName(props.language) }) },
  ...(canAi.value ? [{ value: 'ai' as const, icon: Sparkles, label: t('doc.translations.aiAssist'), desc: t('doc.translations.aiAssistDesc') }] : []),
  { value: 'empty' as const, icon: FilePlus2, label: t('editor.translation.empty'), desc: t('editor.translation.emptyDesc') },
]);
function openAdd(code: string) { target.value = code; prefill.value = 'copy'; addOpen.value = true; }

async function create() {
  const code = target.value;
  if (!code) return;
  adding.value = true;
  try {
    await props.beforeSwitch?.();
    const snap = props.snapshot();
    const r = await apis.docs().addTranslation(props.doc.id, code, prefill.value === 'ai');
    if (prefill.value === 'copy' && snap.content) {
      await apis.docs().saveDraft(props.doc.id, r.language, { contentJson: snap.content, ...(snap.title.trim() ? { title: snap.title.trim() } : {}) });
    }
    toast.success(t('editor.translation.created', { lang: langName(code) }), prefill.value === 'ai' ? t('doc.translations.aiWorking') : undefined);
    invalidate(props.doc.id);
    addOpen.value = false;
    router.push(nav.edit(props.doc.slug, r.language));
  } catch (e) { toast.error(e); } finally { adding.value = false; }
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" size="sm" class="shrink-0 gap-1.5" :aria-label="t('editor.translation.language')">
        <Languages />
        <span class="hidden sm:inline">{{ langName(language) }}</span>
        <ChevronDown class="size-3.5 opacity-60" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="min-w-64">
      <DropdownMenuLabel>{{ t('editor.translation.language') }}</DropdownMenuLabel>
      <DropdownMenuItem v-for="v in doc.variants" :key="v.id" @select="switchTo(v.language)">
        <Check :class="cn('size-4', v.language === language ? 'opacity-100' : 'opacity-0')" />
        <span class="flex-1 whitespace-nowrap">{{ langName(v.language) }}</span>
        <Star v-if="v.language === doc.defaultLanguage" class="size-3.5 text-muted-foreground" />
        <Badge v-if="v.hasDraft" variant="warning" size="sm">{{ t('states.draft') }}</Badge>
      </DropdownMenuItem>
      <template v-if="missing.length">
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{{ t('doc.translations.add') }}</DropdownMenuLabel>
        <DropdownMenuItem v-for="l in missing" :key="l.code" @select="openAdd(l.code)"><Plus />{{ l.name }}</DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>

  <Dialog v-model:open="addOpen" :title="t('editor.translation.addTitle', { lang: target ? langName(target) : '' })" :description="t('doc.translations.desc')">
    <div class="grid gap-2" role="radiogroup" :aria-label="t('editor.translation.prefill')">
      <button
        v-for="o in prefillOptions" :key="o.value" type="button" role="radio" :aria-checked="prefill === o.value"
        :class="cn('flex items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors', prefill === o.value ? 'border-primary bg-primary/5' : 'hover:bg-accent/60')"
        @click="prefill = o.value"
      >
        <component :is="o.icon" :class="cn('mt-0.5 size-4 shrink-0', o.value === 'ai' ? 'text-violet-500' : 'text-muted-foreground')" />
        <span><span class="block font-medium">{{ o.label }}</span><span class="block text-xs text-muted-foreground">{{ o.desc }}</span></span>
      </button>
    </div>
    <template #footer>
      <Button variant="ghost" @click="addOpen = false">{{ t('common.cancel') }}</Button>
      <Button :loading="adding" @click="create"><Plus />{{ t('doc.translations.create') }}</Button>
    </template>
  </Dialog>
</template>
