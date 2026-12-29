<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Bot, Plus, KeyRound, RefreshCw, Ban, Trash2, Power, PowerOff, Copy, Check, TriangleAlert, Clock, Pencil } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, Input, Textarea, FormField, Select, Combobox, Dialog, Badge, EmptyState, Skeleton, Tabs, TabsList, TabsTrigger, TabsContent, confirm } from '@/components/ui';
import { useApis, useSpaces, qk } from '@/composables/useTenant';
import { formatDate, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { ServiceAccount, ApiKeyInfo, CreatedApiKey } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const spaces = useSpaces();
const MCP_URL = (import.meta.env.VITE_MCP_URL as string | undefined) ?? 'http://localhost:3100/mcp';
const key = computed(() => qk.serviceAccountsFull(apis.slug.value));
const list = useQuery({ queryKey: key, queryFn: () => apis.admin().serviceAccounts() });
const refresh = () => {
  qc.invalidateQueries({ queryKey: key.value });
  qc.invalidateQueries({ queryKey: qk.serviceAccounts(apis.slug.value) });
};
const spaceName = (id: string) => spaces.data.value?.find((s) => s.id === id)?.name ?? id.slice(0, 8);
const keyStatus = (k: ApiKeyInfo) => (k.revokedAt ? 'revoked' : k.expiresAt && new Date(k.expiresAt) < new Date() ? 'expired' : 'active');
const showRevoked = ref<Record<string, boolean>>({});
const keysOf = (sa: ServiceAccount) => sa.keys.filter((k) => showRevoked.value[sa.id] || keyStatus(k) === 'active');

// conta
const saOpen = ref(false);
const saName = ref('');
const saDesc = ref('');
const saSaving = ref(false);
/** conta sendo editada (null = criando) */
const saEditing = ref<ServiceAccount | null>(null);
function openCreateSa() { saEditing.value = null; saName.value = ''; saDesc.value = ''; saOpen.value = true; }
function openEditSa(sa: ServiceAccount) { saEditing.value = sa; saName.value = sa.name; saDesc.value = sa.description ?? ''; saOpen.value = true; }
async function submitSa() {
  if (!saName.value.trim()) return;
  saSaving.value = true;
  try {
    if (saEditing.value) {
      await apis.admin().updateServiceAccount(saEditing.value.id, { name: saName.value.trim(), description: saDesc.value.trim() || null });
      toast.success(t('admin.sa.updated'));
      saOpen.value = false;
      refresh();
      return;
    }
    const sa = await apis.admin().createServiceAccount({ name: saName.value.trim(), description: saDesc.value.trim() || null });
    toast.success(t('admin.sa.created'));
    saOpen.value = false;
    refresh();
    openCreateKey({ ...sa, keys: [] });
  } catch (e) { toast.error(e); } finally { saSaving.value = false; }
}
async function toggleSa(sa: ServiceAccount) {
  const disabled = !sa.disabledAt;
  if (disabled && !(await confirm({ title: t('admin.sa.disableTitle', { name: sa.name }), description: t('admin.sa.disableDesc'), confirmText: t('admin.sa.disable'), destructive: true }))) return;
  try { await apis.admin().setServiceAccountDisabled(sa.id, disabled); toast.success(disabled ? t('admin.sa.disabled') : t('admin.sa.enabled')); refresh(); } catch (e) { toast.error(e); }
}
async function deleteSa(sa: ServiceAccount) {
  if (!(await confirm({ title: t('admin.sa.deleteTitle', { name: sa.name }), description: t('admin.sa.deleteDesc'), confirmText: t('common.delete'), destructive: true, typeToConfirm: sa.name }))) return;
  try { await apis.admin().deleteServiceAccount(sa.id); toast.success(t('admin.sa.deleted')); refresh(); } catch (e) { toast.error(e); }
}

// chave
const keyOpen = ref(false);
const keySa = ref<ServiceAccount | null>(null);
const kName = ref('');
const kCap = ref<'read' | 'read_propose' | null>('read');
const kSpaces = ref<string[]>([]);
const kExpires = ref<string | null>('none');
const kSaving = ref(false);
const capOptions = computed(() => (['read', 'read_propose'] as const).map((c) => ({ value: c, label: t(`admin.sa.caps.${c}`), description: t(`admin.sa.capsDesc.${c}`) })));
const expOptions = computed(() => [
  { value: 'none', label: t('admin.sa.never') },
  ...['30', '90', '180', '365'].map((d) => ({ value: d, label: t('admin.sa.inDays', { n: d }) })),
]);
const spaceOptions = computed(() => (spaces.data.value ?? []).filter((s) => !s.archivedAt).map((s) => ({ value: s.id, label: s.name })));
function openCreateKey(sa: ServiceAccount) {
  keySa.value = sa; kName.value = ''; kCap.value = 'read'; kSpaces.value = []; kExpires.value = 'none'; keyOpen.value = true;
}
async function createKey() {
  const sa = keySa.value;
  if (!sa || !kName.value.trim() || !kSpaces.value.length || !kCap.value) return;
  kSaving.value = true;
  try {
    const created = await apis.admin().createKey(sa.id, {
      name: kName.value.trim(), capability: kCap.value, spaceIds: kSpaces.value,
      expiresInDays: kExpires.value && kExpires.value !== 'none' ? Number(kExpires.value) : null,
    });
    keyOpen.value = false;
    refresh();
    showSecret(created, sa.name);
  } catch (e) { toast.error(e); } finally { kSaving.value = false; }
}
async function revokeKey(k: ApiKeyInfo) {
  if (!(await confirm({ title: t('admin.sa.revokeTitle', { name: k.name }), description: t('admin.sa.revokeDesc'), confirmText: t('admin.sa.revoke'), destructive: true }))) return;
  try { await apis.admin().revokeKey(k.id); toast.success(t('admin.sa.revoked')); refresh(); } catch (e) { toast.error(e); }
}
async function rotateKey(k: ApiKeyInfo, sa: ServiceAccount) {
  if (!(await confirm({ title: t('admin.sa.rotateTitle', { name: k.name }), description: t('admin.sa.rotateDesc'), confirmText: t('admin.sa.rotate') }))) return;
  try { const created = await apis.admin().rotateKey(k.id); refresh(); showSecret(created, sa.name); } catch (e) { toast.error(e); }
}

// segredo (exibido uma única vez)
const secret = ref<CreatedApiKey | null>(null);
const secretSa = ref('');
const secretOpen = ref(false);
const secretTab = ref('json');
const copied = ref<string | null>(null);
function showSecret(k: CreatedApiKey, saName: string) { secret.value = k; secretSa.value = saName; secretTab.value = 'json'; secretOpen.value = true; }
const mcpJson = computed(() => JSON.stringify({ mcpServers: { docbase: { type: 'http', url: MCP_URL, headers: { Authorization: `Bearer ${secret.value?.key ?? ''}` } } } }, null, 2));
const mcpCli = computed(() => `claude mcp add --transport http docbase ${MCP_URL} \\\n  --header "Authorization: Bearer ${secret.value?.key ?? ''}"`);
async function copy(text: string, which: string) {
  try { await navigator.clipboard.writeText(text); copied.value = which; setTimeout(() => { copied.value = null; }, 1500); } catch { toast.warning(t('admin.common.copyFailed')); }
}
async function closeSecret() {
  if (await confirm({ title: t('admin.sa.closeSecretTitle'), description: t('admin.sa.closeSecretDesc'), confirmText: t('admin.sa.closeSecretOk') })) {
    secretOpen.value = false;
    secret.value = null;
  }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.serviceAccounts')" :description="t('admin.desc.serviceAccounts')" :icon="Bot">
      <template #actions><Button @click="openCreateSa"><Plus />{{ t('admin.sa.new') }}</Button></template>
    </PageHeader>

    <div v-if="list.isLoading.value" class="grid gap-3"><Skeleton v-for="i in 2" :key="i" class="h-40" /></div>
    <Card v-else-if="!list.data.value?.length">
      <EmptyState :icon="Bot" :title="t('admin.sa.empty')" :description="t('admin.sa.emptyDesc')">
        <Button @click="openCreateSa"><Plus />{{ t('admin.sa.new') }}</Button>
      </EmptyState>
    </Card>
    <div v-else class="grid gap-4">
      <Card v-for="sa in list.data.value" :key="sa.id" :class="sa.disabledAt ? 'opacity-75' : ''">
        <div class="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
          <div class="flex min-w-0 items-start gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10"><Bot class="size-4.5 text-violet-600 dark:text-violet-400" /></span>
            <div class="min-w-0">
              <h3 class="flex items-center gap-2 font-semibold">{{ sa.name }}<Badge v-if="sa.disabledAt" variant="destructive" size="sm">{{ t('admin.sa.disabledBadge') }}</Badge></h3>
              <p class="text-sm text-muted-foreground">{{ sa.description || t('admin.sa.createdAt', { date: formatDate(sa.createdAt) }) }}</p>
            </div>
          </div>
          <div class="flex flex-wrap gap-1">
            <Button size="sm" variant="outline" :disabled="!!sa.disabledAt" @click="openCreateKey(sa)"><KeyRound />{{ t('admin.sa.newKey') }}</Button>
            <Button size="icon-sm" variant="ghost" :aria-label="t('admin.sa.edit')" :title="t('admin.sa.edit')" @click="openEditSa(sa)"><Pencil /></Button>
            <Button size="sm" variant="ghost" @click="toggleSa(sa)"><component :is="sa.disabledAt ? Power : PowerOff" />{{ sa.disabledAt ? t('admin.sa.enable') : t('admin.sa.disable') }}</Button>
            <Button size="icon-sm" variant="ghost" :aria-label="t('common.delete')" @click="deleteSa(sa)"><Trash2 /></Button>
          </div>
        </div>
        <div class="px-5 pb-5">
          <p v-if="!keysOf(sa).length" class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t('admin.sa.noKeys') }}</p>
          <ul v-else class="divide-y rounded-lg border">
            <li v-for="k in keysOf(sa)" :key="k.id" class="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <KeyRound class="size-4 text-muted-foreground" />
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {{ k.name }}
                  <code class="rounded bg-muted px-1.5 text-xs font-normal text-muted-foreground">dbk_{{ k.prefix }}_••••</code>
                  <Badge :variant="k.capability === 'read_propose' ? 'ai' : 'secondary'" size="sm">{{ t(`admin.sa.caps.${k.capability}`) }}</Badge>
                  <Badge v-if="keyStatus(k) !== 'active'" variant="destructive" size="sm">{{ t(`admin.sa.status.${keyStatus(k)}`) }}</Badge>
                </p>
                <p class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  <span>{{ t('admin.sa.scope') }}: {{ k.spaceIds.map(spaceName).join(', ') }}</span>
                  <span>{{ t('admin.sa.lastUsed') }}: {{ k.lastUsedAt ? relativeTime(k.lastUsedAt) : t('admin.sa.neverUsed') }}</span>
                  <span v-if="k.expiresAt" class="inline-flex items-center gap-1"><Clock class="size-3" />{{ t('admin.sa.expires', { date: formatDate(k.expiresAt) }) }}</span>
                </p>
              </div>
              <div v-if="keyStatus(k) !== 'revoked'" class="flex gap-1">
                <Button size="xs" variant="ghost" :disabled="!!sa.disabledAt" @click="rotateKey(k, sa)"><RefreshCw />{{ t('admin.sa.rotate') }}</Button>
                <Button size="xs" variant="ghost" @click="revokeKey(k)"><Ban />{{ t('admin.sa.revoke') }}</Button>
              </div>
            </li>
          </ul>
          <button v-if="sa.keys.some((k) => keyStatus(k) !== 'active')" type="button" class="mt-2 text-xs text-muted-foreground hover:text-foreground" @click="showRevoked[sa.id] = !showRevoked[sa.id]">
            {{ showRevoked[sa.id] ? t('admin.sa.hideInactive') : t('admin.sa.showInactive', { n: sa.keys.filter((k) => keyStatus(k) !== 'active').length }) }}
          </button>
        </div>
      </Card>
    </div>

    <Dialog v-model:open="saOpen" :title="saEditing ? t('admin.sa.editTitle', { name: saEditing.name }) : t('admin.sa.newTitle')" :description="saEditing ? undefined : t('admin.sa.newDesc')">
      <form id="sa-form" class="grid gap-4" @submit.prevent="submitSa">
        <FormField v-slot="{ id }" :label="t('admin.sa.name')" required>
          <Input :id="id" v-model="saName" maxlength="80" :placeholder="t('admin.sa.namePlaceholder')" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.sa.description')">
          <Textarea :id="id" v-model="saDesc" :rows="2" maxlength="500" />
        </FormField>
      </form>
      <template #footer>
        <Button variant="ghost" @click="saOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="sa-form" :loading="saSaving" :disabled="!saName.trim()">{{ saEditing ? t('common.save') : t('admin.sa.create') }}</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="keyOpen" :title="t('admin.sa.newKeyTitle')" :description="keySa?.name">
      <form id="key-form" class="grid gap-4" @submit.prevent="createKey">
        <FormField v-slot="{ id }" :label="t('admin.sa.keyName')" required>
          <Input :id="id" v-model="kName" maxlength="80" :placeholder="t('admin.sa.keyNamePlaceholder')" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.sa.capability')">
          <Select :id="id" v-model="kCap" :options="capOptions" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.sa.spaces')" :hint="t('admin.sa.spacesHint')" required>
          <Combobox :id="id" v-model="kSpaces" multiple :options="spaceOptions" :placeholder="t('admin.sa.pickSpaces')" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.sa.expiration')">
          <Select :id="id" v-model="kExpires" :options="expOptions" />
        </FormField>
      </form>
      <template #footer>
        <Button variant="ghost" @click="keyOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="key-form" :loading="kSaving" :disabled="!kName.trim() || !kSpaces.length"><KeyRound />{{ t('admin.sa.generate') }}</Button>
      </template>
    </Dialog>

    <Dialog :open="secretOpen" :title="t('admin.sa.secretTitle')" :description="t('admin.sa.secretDesc', { name: secretSa })" size="lg" prevent-outside hide-close @update:open="(v: boolean) => { if (!v) closeSecret(); }">
      <div v-if="secret" class="grid gap-4">
        <div class="flex gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-amber-600" />
          <p>{{ t('admin.sa.secretOnce') }}</p>
        </div>
        <div class="flex gap-2">
          <Input :model-value="secret.key" readonly class="font-mono text-xs" :aria-label="t('admin.sa.secretTitle')" @focus="($event.target as HTMLInputElement).select()" />
          <Button variant="outline" @click="copy(secret.key, 'key')"><Check v-if="copied === 'key'" /><Copy v-else />{{ t('admin.common.copy') }}</Button>
        </div>
        <div>
          <p class="mb-2 text-sm font-medium">{{ t('admin.sa.mcpTitle') }}</p>
          <Tabs v-model="secretTab">
            <TabsList class="mb-2">
              <TabsTrigger value="json">mcp.json</TabsTrigger>
              <TabsTrigger value="cli">Claude Code</TabsTrigger>
            </TabsList>
            <TabsContent value="json">
              <div class="relative">
                <pre class="overflow-x-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed"><code>{{ mcpJson }}</code></pre>
                <Button size="icon-xs" variant="ghost" class="absolute right-2 top-2" :aria-label="t('admin.common.copy')" @click="copy(mcpJson, 'json')"><Check v-if="copied === 'json'" /><Copy v-else /></Button>
              </div>
            </TabsContent>
            <TabsContent value="cli">
              <div class="relative">
                <pre class="overflow-x-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed"><code>{{ mcpCli }}</code></pre>
                <Button size="icon-xs" variant="ghost" class="absolute right-2 top-2" :aria-label="t('admin.common.copy')" @click="copy(mcpCli, 'cli')"><Check v-if="copied === 'cli'" /><Copy v-else /></Button>
              </div>
            </TabsContent>
          </Tabs>
          <p class="mt-2 text-xs text-muted-foreground">{{ t('admin.sa.mcpHint', { url: MCP_URL }) }}</p>
        </div>
      </div>
      <template #footer><Button @click="closeSecret">{{ t('admin.sa.done') }}</Button></template>
    </Dialog>
  </div>
</template>
