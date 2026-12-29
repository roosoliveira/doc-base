<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQueryClient } from '@tanstack/vue-query';
import { Globe, ExternalLink, Info } from 'lucide-vue-next';
import { Button, Input, FormField, Select, Switch, Badge } from '@/components/ui';
import { useApis, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { Space, PublicSiteInput } from '@/api';

const props = defineProps<{ space: Space }>();
const emit = defineEmits<{ updated: [s: Space] }>();
const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const PUBLIC_BASE = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined) ?? 'http://localhost:3300';

const enabled = ref(false);
const slug = ref('');
const domain = ref('');
const accent = ref('');
const font = ref<'inter' | 'serif' | 'mono' | null>('inter');
const title = ref('');
const original = ref('');
const state = () => JSON.stringify([enabled.value, slug.value, domain.value, accent.value, font.value, title.value]);
watch(() => props.space, (s) => {
  const ps = s.publicSite ?? { enabled: false };
  const th = (ps.theme ?? {}) as Record<string, string | undefined>;
  enabled.value = !!ps.enabled;
  slug.value = ps.slug ?? s.slug;
  domain.value = ps.domain ?? '';
  accent.value = th.accentColor ?? '';
  font.value = (th.font as 'inter' | 'serif' | 'mono') ?? 'inter';
  title.value = th.title ?? '';
  original.value = state();
}, { immediate: true });
const dirty = computed(() => state() !== original.value);

const slugError = computed(() => (/^[a-z0-9-]{2,60}$/.test(slug.value) ? null : t('admin.site.slugError')));
const accentError = computed(() => (!accent.value || /^#[0-9a-fA-F]{6}$/.test(accent.value) ? null : t('admin.tenant.accentError')));
const domainError = computed(() => (!domain.value || /^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain.value) ? null : t('admin.site.domainError')));
const url = computed(() => `${PUBLIC_BASE}/s/${slug.value}`);
const fontOptions = computed(() => (['inter', 'serif', 'mono'] as const).map((f) => ({ value: f, label: t(`admin.site.fonts.${f}`) })));

const saving = ref(false);
async function save() {
  if (slugError.value || accentError.value || domainError.value) return;
  saving.value = true;
  try {
    const prevTheme = (props.space.publicSite?.theme ?? {}) as Record<string, unknown>;
    const theme: NonNullable<PublicSiteInput['theme']> = { font: font.value ?? 'inter' };
    if (accent.value) theme.accentColor = accent.value;
    if (title.value.trim()) theme.title = title.value.trim();
    if (typeof prevTheme.logoImageId === 'string') theme.logoImageId = prevTheme.logoImageId;
    const s = await apis.admin().setPublicSite(props.space.id, { enabled: enabled.value, slug: slug.value, domain: domain.value.trim() || null, theme });
    toast.success(enabled.value ? t('admin.site.enabledToast') : t('admin.site.savedToast'));
    qc.invalidateQueries({ queryKey: qk.spaces(apis.slug.value) });
    emit('updated', s);
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
</script>

<template>
  <form class="grid gap-5" @submit.prevent="save">
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
      <div class="flex items-center gap-3">
        <span class="flex size-9 items-center justify-center rounded-lg bg-muted"><Globe class="size-4.5 text-muted-foreground" /></span>
        <div>
          <p class="text-sm font-medium">{{ t('admin.site.enable') }}</p>
          <p class="text-xs text-muted-foreground">{{ t('admin.site.enableDesc') }}</p>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <Badge :variant="space.publicSite?.enabled ? 'success' : 'secondary'">{{ space.publicSite?.enabled ? t('admin.site.online') : t('admin.site.offline') }}</Badge>
        <Switch v-model="enabled" :aria-label="t('admin.site.enable')" />
      </div>
    </div>

    <div v-if="space.publicSite?.enabled" class="flex flex-wrap items-center gap-2 text-sm">
      <span class="text-muted-foreground">{{ t('admin.site.liveAt') }}</span>
      <a :href="`${PUBLIC_BASE}/s/${space.publicSite.slug}`" target="_blank" rel="noopener" class="inline-flex items-center gap-1 font-medium text-primary hover:underline">{{ PUBLIC_BASE }}/s/{{ space.publicSite.slug }}<ExternalLink class="size-3.5" /></a>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      <FormField v-slot="{ id }" :label="t('admin.site.slug')" :error="slugError" :hint="url" required>
        <Input :id="id" v-model="slug" maxlength="60" class="font-mono" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.site.domain')" :error="domainError" :hint="t('admin.site.domainHint')">
        <Input :id="id" v-model="domain" placeholder="docs.suaempresa.com.br" maxlength="253" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.site.title')" :hint="t('admin.site.titleHint')">
        <Input :id="id" v-model="title" maxlength="120" :placeholder="space.name" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.site.font')">
        <Select :id="id" v-model="font" :options="fontOptions" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('admin.tenant.accent')" :error="accentError" :hint="t('admin.site.accentHint')">
        <div class="flex items-center gap-2">
          <input type="color" :value="accent && !accentError ? accent : '#4f46e5'" class="size-9 cursor-pointer rounded-md border bg-transparent" :aria-label="t('admin.tenant.accent')" @input="accent = ($event.target as HTMLInputElement).value" />
          <Input :id="id" v-model="accent" class="w-32 font-mono" maxlength="7" placeholder="#4f46e5" />
        </div>
      </FormField>
    </div>

    <p class="flex gap-2 text-xs text-muted-foreground"><Info class="size-3.5 shrink-0" />{{ t('admin.site.publishedOnly') }}</p>

    <div class="flex items-center justify-end gap-2 border-t pt-4">
      <Button v-if="enabled" variant="outline" as-child><a :href="url" target="_blank" rel="noopener"><ExternalLink />{{ t('admin.site.open') }}</a></Button>
      <Button type="submit" :loading="saving" :disabled="!dirty || !!slugError || !!accentError || !!domainError">{{ t('common.save') }}</Button>
    </div>
  </form>
</template>
