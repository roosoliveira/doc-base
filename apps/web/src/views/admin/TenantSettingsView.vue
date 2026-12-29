<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Building2, ImagePlus, Trash2, TriangleAlert, ChevronRight } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import TenantLogo from '@/components/layout/TenantLogo.vue';
import { Card, Button, Input, FormField, Select, Skeleton, Badge } from '@/components/ui';
import { useApis } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useSessionStore } from '@/stores/session';
import { uploadToPresigned } from '@/api';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const session = useSessionStore();

const ACCENTS = ['#4f46e5', '#0ea5e9', '#0d9488', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#db2777', '#7c3aed', '#334155'];
const name = ref('');
const defaultLanguage = ref<string | null>('pt-BR');
const accent = ref('#4f46e5');
const logoImageId = ref<string | null>(null);
const saving = ref(false);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

watch(() => session.tenant, (tn) => {
  if (!tn) return;
  name.value = tn.name;
  defaultLanguage.value = tn.defaultLanguage;
  accent.value = tn.theme?.accentColor || '#4f46e5';
  logoImageId.value = tn.theme?.logoImageId ?? null;
}, { immediate: true });

const langOptions = computed(() => (session.tenant?.languages ?? [{ code: 'pt-BR', name: 'Português (Brasil)' }]).map((l) => ({ value: l.code, label: l.name })));
const validAccent = computed(() => /^#[0-9a-fA-F]{6}$/.test(accent.value));
const nameError = computed(() => (name.value.trim().length < 2 ? t('admin.tenant.nameError') : null));
const dirty = computed(() => {
  const tn = session.tenant;
  if (!tn) return false;
  return name.value !== tn.name || defaultLanguage.value !== tn.defaultLanguage || accent.value !== (tn.theme?.accentColor || '#4f46e5') || logoImageId.value !== (tn.theme?.logoImageId ?? null);
});
const preview = computed(() => ({ ...(session.tenant?.theme ?? {}), accentColor: validAccent.value ? accent.value : '#4f46e5', logoImageId: logoImageId.value }));

async function onFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) { toast.warning(t('admin.tenant.logoBadType')); return; }
  if (file.size > 5 * 1024 * 1024) { toast.warning(t('admin.tenant.logoTooBig')); return; }
  uploading.value = true;
  try {
    const up = await apis.tenant().createImageUpload({ documentId: null, filename: file.name, contentType: file.type, size: file.size });
    await uploadToPresigned(up.uploadUrl, file, up.headers ?? { 'content-type': file.type });
    const img = await apis.tenant().confirmImage(up.id);
    logoImageId.value = img.id;
  } catch (e) { toast.error(e); } finally { uploading.value = false; }
}

async function save() {
  if (nameError.value || !validAccent.value) return;
  saving.value = true;
  try {
    await apis.tenant().update({
      name: name.value.trim(),
      defaultLanguage: defaultLanguage.value ?? undefined,
      theme: { accentColor: accent.value, logoImageId: logoImageId.value },
    });
    await session.refreshTenant();
    await session.fetchMe(true);
    toast.success(t('admin.tenant.saved'));
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
function reset() {
  const tn = session.tenant;
  if (!tn) return;
  name.value = tn.name; defaultLanguage.value = tn.defaultLanguage; accent.value = tn.theme?.accentColor || '#4f46e5'; logoImageId.value = tn.theme?.logoImageId ?? null;
}
const quotas = computed(() => session.tenant?.quotas ?? {});
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.tenant')" :description="t('admin.desc.tenant')" :icon="Building2" />
    <div v-if="!session.tenant" class="grid gap-3"><Skeleton class="h-48" /><Skeleton class="h-32" /></div>
    <div v-else class="grid gap-6">
      <Card :title="t('admin.tenant.identity')" :description="t('admin.tenant.identityDesc')">
        <form class="grid gap-5 px-5 pb-5 pt-4" @submit.prevent="save">
          <FormField v-slot="{ id }" :label="t('admin.tenant.name')" :error="nameError" required>
            <Input :id="id" v-model="name" maxlength="120" class="max-w-md" />
          </FormField>
          <FormField :label="t('admin.tenant.slug')" :hint="t('admin.tenant.slugHint')">
            <code class="w-fit rounded-md bg-muted px-2 py-1 text-sm">/t/{{ session.tenant.slug }}</code>
          </FormField>

          <div class="grid gap-1.5">
            <span class="text-sm font-medium">{{ t('admin.tenant.logo') }}</span>
            <div class="flex flex-wrap items-center gap-4">
              <TenantLogo :slug="session.tenant.slug" :name="name || session.tenant.name" :theme="preview" size="lg" />
              <div class="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" :loading="uploading" @click="fileInput?.click()"><ImagePlus />{{ logoImageId ? t('admin.tenant.changeLogo') : t('admin.tenant.uploadLogo') }}</Button>
                <Button v-if="logoImageId" type="button" variant="ghost" size="sm" @click="logoImageId = null"><Trash2 />{{ t('admin.tenant.removeLogo') }}</Button>
              </div>
              <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" class="hidden" @change="onFile" />
            </div>
            <p class="text-xs text-muted-foreground">{{ t('admin.tenant.logoHint') }}</p>
          </div>

          <FormField v-slot="{ id }" :label="t('admin.tenant.accent')" :hint="t('admin.tenant.accentHint')" :error="validAccent ? null : t('admin.tenant.accentError')">
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="c in ACCENTS" :key="c" type="button" :aria-label="c" :aria-pressed="accent.toLowerCase() === c"
                  class="size-7 rounded-full border-2 transition hover:scale-110" :class="accent.toLowerCase() === c ? 'border-foreground' : 'border-transparent'"
                  :style="{ backgroundColor: c }" @click="accent = c"
                />
              </div>
              <label class="flex items-center gap-2">
                <input type="color" :value="validAccent ? accent : '#4f46e5'" class="size-8 cursor-pointer rounded-md border bg-transparent" :aria-label="t('admin.tenant.accent')" @input="accent = ($event.target as HTMLInputElement).value" />
                <Input :id="id" v-model="accent" class="w-28 font-mono" maxlength="7" />
              </label>
            </div>
          </FormField>

          <FormField v-slot="{ id }" :label="t('admin.tenant.defaultLanguage')" :hint="t('admin.tenant.defaultLanguageHint')">
            <Select :id="id" v-model="defaultLanguage" :options="langOptions" class="max-w-xs" />
          </FormField>

          <div class="flex items-center justify-end gap-2 border-t pt-4">
            <Button type="button" variant="ghost" :disabled="!dirty" @click="reset">{{ t('common.discard') }}</Button>
            <Button type="submit" :loading="saving" :disabled="!dirty || !!nameError || !validAccent">{{ t('common.save') }}</Button>
          </div>
        </form>
      </Card>

      <Card :title="t('admin.tenant.quotas')" :description="t('admin.tenant.quotasDesc')">
        <dl class="grid grid-cols-2 gap-4 px-5 pb-5 pt-4 sm:grid-cols-4">
          <div v-for="k in ['maxUsers', 'maxDocuments', 'maxStorageMb', 'mcpRequestsPerMinute']" :key="k" class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">{{ t(`admin.quotas.${k}`) }}</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums">{{ quotas[k]?.toLocaleString() ?? '—' }}</dd>
          </div>
        </dl>
      </Card>

      <RouterLink v-if="session.isOwner" :to="nav.admin('zona-de-perigo')" class="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-sm transition hover:bg-red-500/10">
        <TriangleAlert class="size-5 text-red-600" />
        <div class="flex-1">
          <p class="font-medium">{{ t('admin.sections.danger') }}</p>
          <p class="text-muted-foreground">{{ t('admin.danger.linkDesc') }}</p>
        </div>
        <Badge variant="destructive" size="sm">{{ t('roles.tenant.owner') }}</Badge>
        <ChevronRight class="size-4 text-muted-foreground" />
      </RouterLink>
    </div>
  </div>
</template>
