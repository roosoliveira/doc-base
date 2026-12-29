<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { Plug, BookOpenCheck, FilePen, Building2, Info, AlertCircle, Check } from 'lucide-vue-next';
import { Button, Skeleton } from '@/components/ui';
import DocBaseLogo from '@/components/layout/DocBaseLogo.vue';
import TenantLogo from '@/components/layout/TenantLogo.vue';
import { oauthApi, isApiError } from '@/api';
import { useSessionStore } from '@/stores/session';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

const { t } = useI18n();
const route = useRoute();
const session = useSessionStore();

const params = computed(() => {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(route.query)) if (typeof v === 'string') p[k] = v;
  return p;
});
const queryString = computed(() => new URLSearchParams(params.value).toString());
const info = useQuery({ queryKey: ['oauth-info', queryString], queryFn: () => oauthApi.info(queryString.value), retry: false });
const scopes = computed(() => {
  const s = info.data.value?.scope ?? params.value.scope ?? 'docs:read';
  return (Array.isArray(s) ? s : s.split(/\s+/)).filter(Boolean);
});
const tenantId = ref<string | null>(null);
watch(() => info.data.value, (d) => { if (d?.tenants.length === 1) tenantId.value = d.tenants[0].id; });
const busy = ref<'allow' | 'deny' | null>(null);

const SCOPE_META: Record<string, { icon: typeof Plug; key: string }> = {
  'docs:read': { icon: BookOpenCheck, key: 'oauth.scopes.read' },
  'docs:propose': { icon: FilePen, key: 'oauth.scopes.propose' },
};

async function decide(allow: boolean) {
  if (allow && !tenantId.value) return;
  busy.value = allow ? 'allow' : 'deny';
  try {
    const r = allow ? await oauthApi.authorize({ ...params.value, tenant_id: tenantId.value! }) : await oauthApi.deny(params.value);
    window.location.href = r.redirectTo;
  } catch (e) {
    toast.error(e);
    busy.value = null;
  }
}
</script>

<template>
  <div>
    <div v-if="info.isLoading.value" class="grid gap-4"><Skeleton class="h-14 w-14 rounded-2xl" /><Skeleton class="h-8 w-3/4" /><Skeleton class="h-40 w-full" /></div>
    <div v-else-if="info.isError.value" class="rounded-xl border bg-card p-6 text-center">
      <AlertCircle class="mx-auto mb-3 size-8 text-destructive" />
      <h1 class="font-semibold">{{ t('oauth.invalid') }}</h1>
      <p class="mt-1 text-sm text-muted-foreground">{{ isApiError(info.error.value) ? info.error.value.message : '' }}</p>
    </div>
    <div v-else-if="info.data.value">
      <div class="mb-6 flex items-center gap-3">
        <div class="flex size-12 items-center justify-center rounded-2xl border bg-card shadow-sm"><Plug class="size-5 text-primary" /></div>
        <div class="h-px w-8 border-t border-dashed" />
        <DocBaseLogo class="[&_svg]:size-12" />
      </div>
      <h1 class="text-2xl font-semibold tracking-tight">{{ t('oauth.title', { client: info.data.value.clientName }) }}</h1>
      <p class="mt-1.5 text-sm text-muted-foreground">{{ t('oauth.signedAs', { email: session.user?.email }) }}</p>

      <section class="mt-6 rounded-xl border bg-card">
        <p class="border-b px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('oauth.permissions') }}</p>
        <ul class="divide-y">
          <li v-for="s in scopes" :key="s" class="flex items-start gap-3 px-4 py-3">
            <component :is="SCOPE_META[s]?.icon ?? Check" class="mt-0.5 size-4 text-primary" />
            <div>
              <p class="text-sm font-medium">{{ SCOPE_META[s] ? t(`${SCOPE_META[s].key}.title`) : s }}</p>
              <p v-if="SCOPE_META[s]" class="text-xs text-muted-foreground">{{ t(`${SCOPE_META[s].key}.desc`) }}</p>
            </div>
          </li>
        </ul>
      </section>

      <section class="mt-6">
        <h2 class="text-sm font-semibold">{{ t('oauth.pickTenant') }} <span class="text-destructive">*</span></h2>
        <p class="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground"><Info class="mt-px size-3.5 shrink-0" />{{ t('oauth.pickTenantHint') }}</p>
        <div class="mt-3 grid gap-2" role="radiogroup" :aria-label="t('oauth.pickTenant')">
          <button
            v-for="tn in info.data.value.tenants" :key="tn.id" type="button" role="radio" :aria-checked="tenantId === tn.id"
            :class="cn('flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left transition hover:border-primary/40', tenantId === tn.id && 'border-primary ring-2 ring-primary/20')"
            @click="tenantId = tn.id"
          >
            <TenantLogo :slug="tn.slug" :name="tn.name" />
            <span class="flex-1"><span class="block text-sm font-medium">{{ tn.name }}</span><span class="block text-xs text-muted-foreground">{{ tn.slug }}</span></span>
            <span :class="cn('flex size-4.5 items-center justify-center rounded-full border', tenantId === tn.id && 'border-primary bg-primary')"><span v-if="tenantId === tn.id" class="size-1.5 rounded-full bg-primary-foreground" /></span>
          </button>
          <p v-if="!info.data.value.tenants.length" class="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground"><Building2 class="size-4" />{{ t('oauth.noTenants') }}</p>
        </div>
      </section>

      <div class="mt-8 grid grid-cols-2 gap-3">
        <Button variant="outline" size="lg" :loading="busy === 'deny'" :disabled="!!busy" @click="decide(false)">{{ t('oauth.deny') }}</Button>
        <Button size="lg" :loading="busy === 'allow'" :disabled="!tenantId || !!busy" @click="decide(true)">{{ t('oauth.allow') }}</Button>
      </div>
      <p class="mt-4 text-center text-xs text-muted-foreground">{{ t('oauth.revokeHint') }}</p>
    </div>
  </div>
</template>
