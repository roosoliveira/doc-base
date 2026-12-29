<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  Building2, Plus, MoreHorizontal, Pause, Play, Gauge, Trash2, Undo2, Siren, ExternalLink, Copy, Check, Ban, Clock,
} from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import {
  Button, Input, Textarea, FormField, Dialog, DataTable, Badge, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  confirm, type Column,
} from '@/components/ui';
import { platformApi, DEFAULT_QUOTAS, type PlatformTenant, type Quotas } from '@/api';
import { useSessionStore } from '@/stores/session';
import { formatBytes, formatDate, formatDateTime, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const router = useRouter();
const qc = useQueryClient();
const session = useSessionStore();
const KEY = ['platform', 'tenants'];
const list = useQuery({ queryKey: KEY, queryFn: () => platformApi.tenants() });
const refresh = () => qc.invalidateQueries({ queryKey: KEY });

const columns = computed<Column<PlatformTenant>[]>(() => [
  { key: 'name', label: t('platform.tenants.name'), sortable: true, accessor: (x) => `${x.name} ${x.slug}` },
  { key: 'status', label: t('platform.tenants.status'), sortable: true },
  { key: 'users', label: t('platform.tenants.users'), sortable: true, align: 'right' },
  { key: 'documents', label: t('platform.tenants.documents'), sortable: true, align: 'right' },
  { key: 'storageBytes', label: t('platform.tenants.storage'), sortable: true, align: 'right' },
  { key: 'mcpReads30d', label: t('platform.tenants.mcp'), sortable: true, align: 'right' },
  { key: 'createdAt', label: t('platform.tenants.created'), sortable: true },
]);
const statusVariant = (s: string) => (s === 'active' ? 'success' : s === 'suspended' ? 'warning' : 'destructive');
const isMember = (x: PlatformTenant) => session.tenants.some((m) => m.slug === x.slug);

// ── acessos emergenciais concedidos nesta sessão (a API não lista para o Super-admin) ──
type Grant = { id: string; expiresAt: string };
const LS = 'docbase.platform.emergency';
const grants = ref<Record<string, Grant>>(JSON.parse(localStorage.getItem(LS) ?? '{}'));
const activeGrant = (x: PlatformTenant) => { const g = grants.value[x.id]; return g && new Date(g.expiresAt) > new Date() ? g : null; };
const persist = () => localStorage.setItem(LS, JSON.stringify(grants.value));

// criar
const createOpen = ref(false);
const cName = ref('');
const cSlug = ref('');
const cEmail = ref('');
const creating = ref(false);
const created = ref<{ slug: string; devLink?: string } | null>(null);
const copied = ref(false);
const slugOk = computed(() => !cSlug.value || /^[a-z0-9-]{2,60}$/.test(cSlug.value));
const emailOk = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail.value));
function openCreate() { cName.value = ''; cSlug.value = ''; cEmail.value = ''; created.value = null; createOpen.value = true; }
async function create() {
  if (cName.value.trim().length < 2 || !slugOk.value || !emailOk.value) return;
  creating.value = true;
  try {
    const r = await platformApi.createTenant({ name: cName.value.trim(), slug: cSlug.value || undefined, ownerEmail: cEmail.value.trim() });
    toast.success(t('platform.tenants.createdToast', { name: r.name }));
    refresh();
    created.value = { slug: r.slug, devLink: r.devToken ? `${window.location.origin}/convite/${r.devToken}` : undefined };
    if (!r.devToken) createOpen.value = false;
    session.fetchMe(true);
  } catch (e) { toast.error(e); } finally { creating.value = false; }
}
async function copy(s: string) { await navigator.clipboard.writeText(s); copied.value = true; setTimeout(() => { copied.value = false; }, 1500); }

// status / exclusão
async function setStatus(x: PlatformTenant, status: 'active' | 'suspended') {
  if (status === 'suspended' && !(await confirm({ title: t('platform.tenants.suspendTitle', { name: x.name }), description: t('platform.tenants.suspendDesc'), confirmText: t('platform.tenants.suspend'), destructive: true }))) return;
  try { await platformApi.setStatus(x.id, status); toast.success(status === 'active' ? t('platform.tenants.activated') : t('platform.tenants.suspended')); refresh(); } catch (e) { toast.error(e); }
}
async function scheduleDeletion(x: PlatformTenant) {
  if (!(await confirm({ title: t('platform.tenants.deleteTitle', { name: x.name }), description: t('platform.tenants.deleteDesc'), confirmText: t('platform.tenants.scheduleDeletion'), destructive: true, typeToConfirm: x.slug }))) return;
  try { const r = await platformApi.scheduleDeletion(x.id); toast.success(t('platform.tenants.deletionScheduled', { date: formatDate(r.purgeAt) })); refresh(); } catch (e) { toast.error(e); }
}
async function cancelDeletion(x: PlatformTenant) {
  try { await platformApi.cancelDeletion(x.id); toast.success(t('platform.tenants.deletionCancelled')); refresh(); } catch (e) { toast.error(e); }
}

// cotas
const quotaOpen = ref(false);
const quotaTenant = ref<PlatformTenant | null>(null);
const quotas = ref<Record<keyof Quotas, number | null>>({ maxStorageMb: null, maxUsers: null, maxDocuments: null, mcpRequestsPerMinute: null });
const QUOTA_KEYS = Object.keys(DEFAULT_QUOTAS) as (keyof Quotas)[];
const quotaSaving = ref(false);
function openQuotas(x: PlatformTenant) {
  quotaTenant.value = x;
  for (const k of QUOTA_KEYS) quotas.value[k] = x.quotas?.[k] ?? null;
  quotaOpen.value = true;
}
const quotaValid = computed(() => QUOTA_KEYS.every((k) => quotas.value[k] == null || (quotas.value[k] as unknown) === '' || (Number.isInteger(Number(quotas.value[k])) && Number(quotas.value[k]) > 0)));
async function saveQuotas() {
  const x = quotaTenant.value;
  if (!x || !quotaValid.value) return;
  quotaSaving.value = true;
  try {
    const body: Partial<Quotas> = {};
    for (const k of QUOTA_KEYS) { const v = quotas.value[k]; if (v != null && (v as unknown) !== '') body[k] = Number(v); }
    await platformApi.setQuotas(x.id, body);
    toast.success(t('platform.tenants.quotasSaved'));
    quotaOpen.value = false;
    refresh();
  } catch (e) { toast.error(e); } finally { quotaSaving.value = false; }
}

// acesso emergencial
const eaOpen = ref(false);
const eaTenant = ref<PlatformTenant | null>(null);
const eaReason = ref('');
const eaHours = ref<number>(2);
const eaSaving = ref(false);
function openEmergency(x: PlatformTenant) { eaTenant.value = x; eaReason.value = ''; eaHours.value = 2; eaOpen.value = true; }
const eaValid = computed(() => eaReason.value.trim().length >= 10 && Number.isInteger(Number(eaHours.value)) && eaHours.value >= 1 && eaHours.value <= 72);
async function requestEmergency() {
  const x = eaTenant.value;
  if (!x || !eaValid.value) return;
  eaSaving.value = true;
  try {
    const r = await platformApi.emergencyAccess(x.id, eaReason.value.trim(), Number(eaHours.value));
    grants.value = { ...grants.value, [x.id]: { id: r.id, expiresAt: String(r.expiresAt) } };
    persist();
    toast.success(t('platform.tenants.emergencyGranted', { when: formatDateTime(r.expiresAt) }));
    eaOpen.value = false;
    openTenant(x);
  } catch (e) { toast.error(e); } finally { eaSaving.value = false; }
}
async function revokeEmergency(x: PlatformTenant) {
  const g = grants.value[x.id];
  if (!g) return;
  try {
    await platformApi.revokeEmergency(g.id);
    const { [x.id]: _, ...rest } = grants.value;
    grants.value = rest;
    persist();
    toast.success(t('platform.tenants.emergencyRevoked'));
  } catch (e) { toast.error(e); }
}
function openTenant(x: PlatformTenant) {
  session.clearTenant();
  router.push({ name: 'home', params: { tenant: x.slug } });
}
</script>

<template>
  <div>
    <PageHeader :title="t('platform.sections.tenants')" :description="t('platform.desc.tenants')" :icon="Building2">
      <template #actions><Button @click="openCreate"><Plus />{{ t('platform.tenants.new') }}</Button></template>
    </PageHeader>

    <DataTable :columns="columns" :rows="list.data.value" :loading="list.isLoading.value" searchable :empty-icon="Building2" :empty-title="t('platform.tenants.empty')">
      <template #cell-name="{ row }">
        <p class="whitespace-nowrap font-medium">{{ row.name }}</p>
        <p class="text-xs text-muted-foreground">/t/{{ row.slug }}</p>
        <p v-if="activeGrant(row)" class="mt-1"><Badge variant="warning" size="sm"><Siren />{{ t('platform.tenants.emergencyUntil', { when: relativeTime(activeGrant(row)!.expiresAt) }) }}</Badge></p>
      </template>
      <template #cell-status="{ row }">
        <Badge :variant="statusVariant(row.status)" size="sm">{{ t(`platform.tenants.statuses.${row.status}`) }}</Badge>
        <p v-if="row.deletionScheduledAt" class="mt-1 flex items-center gap-1 text-xs text-red-600"><Clock class="size-3" />{{ formatDate(row.deletionScheduledAt) }}</p>
      </template>
      <template #cell-users="{ row }"><span class="tabular-nums">{{ row.users }}<span v-if="row.quotas?.maxUsers" class="text-muted-foreground">/{{ row.quotas.maxUsers }}</span></span></template>
      <template #cell-documents="{ row }"><span class="tabular-nums">{{ row.documents }}</span></template>
      <template #cell-storageBytes="{ row }"><span class="tabular-nums">{{ formatBytes(row.storageBytes) }}</span></template>
      <template #cell-mcpReads30d="{ row }"><span class="tabular-nums">{{ row.mcpReads30d }}</span></template>
      <template #cell-createdAt="{ row }"><span class="whitespace-nowrap text-muted-foreground">{{ formatDate(row.createdAt) }}</span></template>
      <template #actions="{ row }">
        <div class="flex justify-end gap-1">
          <Button v-if="row.status === 'active' && (isMember(row) || activeGrant(row))" size="xs" variant="outline" @click="openTenant(row)"><ExternalLink />{{ t('platform.tenants.open') }}</Button>
          <Button v-else-if="row.status === 'active'" size="xs" variant="outline" @click="openEmergency(row)"><Siren />{{ t('platform.tenants.emergency') }}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger as-child><Button size="icon-sm" variant="ghost" :aria-label="t('common.moreActions')"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-56">
              <DropdownMenuItem v-if="row.status === 'active'" @select="openEmergency(row)"><Siren />{{ t('platform.tenants.emergency') }}</DropdownMenuItem>
              <DropdownMenuItem v-if="activeGrant(row)" destructive @select="revokeEmergency(row)"><Ban />{{ t('platform.tenants.revokeEmergency') }}</DropdownMenuItem>
              <DropdownMenuItem @select="openQuotas(row)"><Gauge />{{ t('platform.tenants.quotas') }}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem v-if="row.status === 'active'" @select="setStatus(row, 'suspended')"><Pause />{{ t('platform.tenants.suspend') }}</DropdownMenuItem>
              <DropdownMenuItem v-else-if="row.status === 'suspended'" @select="setStatus(row, 'active')"><Play />{{ t('platform.tenants.activate') }}</DropdownMenuItem>
              <DropdownMenuItem v-if="row.status === 'pending_deletion'" @select="cancelDeletion(row)"><Undo2 />{{ t('platform.tenants.cancelDeletion') }}</DropdownMenuItem>
              <DropdownMenuItem v-else destructive @select="scheduleDeletion(row)"><Trash2 />{{ t('platform.tenants.scheduleDeletion') }}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </template>
    </DataTable>

    <!-- criar -->
    <Dialog v-model:open="createOpen" :title="t('platform.tenants.newTitle')" :description="t('platform.tenants.newDesc')">
      <form v-if="!created" id="tenant-form" class="grid gap-4" @submit.prevent="create">
        <FormField v-slot="{ id }" :label="t('platform.tenants.name')" required>
          <Input :id="id" v-model="cName" maxlength="120" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('platform.tenants.slug')" :hint="t('platform.tenants.slugHint')" :error="slugOk ? null : t('admin.site.slugError')">
          <Input :id="id" v-model="cSlug" maxlength="60" class="font-mono" />
        </FormField>
        <FormField v-slot="{ id }" :label="t('platform.tenants.ownerEmail')" :hint="t('platform.tenants.ownerEmailHint')" required>
          <Input :id="id" v-model="cEmail" type="email" autocomplete="off" />
        </FormField>
      </form>
      <div v-else class="grid gap-3">
        <p class="text-sm">{{ t('platform.tenants.invitePending') }}</p>
        <div v-if="created.devLink" class="flex gap-2">
          <Input :model-value="created.devLink" readonly class="font-mono text-xs" />
          <Button variant="outline" size="icon" :aria-label="t('admin.common.copy')" @click="copy(created.devLink)"><Check v-if="copied" /><Copy v-else /></Button>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('admin.members.devLinkDesc') }}</p>
      </div>
      <template #footer>
        <template v-if="!created">
          <Button variant="ghost" @click="createOpen = false">{{ t('common.cancel') }}</Button>
          <Button type="submit" form="tenant-form" :loading="creating" :disabled="cName.trim().length < 2 || !slugOk || !emailOk"><Plus />{{ t('platform.tenants.create') }}</Button>
        </template>
        <Button v-else @click="createOpen = false">{{ t('common.close') }}</Button>
      </template>
    </Dialog>

    <!-- cotas -->
    <Dialog v-model:open="quotaOpen" :title="t('platform.tenants.quotasTitle', { name: quotaTenant?.name })" :description="t('platform.tenants.quotasDesc')">
      <form id="quota-form" class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveQuotas">
        <FormField v-for="k in QUOTA_KEYS" :key="k" v-slot="{ id }" :label="t(`admin.quotas.${k}`)" :hint="t('platform.tenants.defaultValue', { n: DEFAULT_QUOTAS[k].toLocaleString() })">
          <Input :id="id" v-model.number="quotas[k]" type="number" min="1" :placeholder="String(DEFAULT_QUOTAS[k])" />
        </FormField>
      </form>
      <template #footer>
        <Button variant="ghost" @click="quotaOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="quota-form" :loading="quotaSaving" :disabled="!quotaValid">{{ t('common.save') }}</Button>
      </template>
    </Dialog>

    <!-- acesso emergencial -->
    <Dialog v-model:open="eaOpen" :title="t('platform.tenants.emergencyTitle', { name: eaTenant?.name })" :description="t('platform.tenants.emergencyDesc')">
      <form id="ea-form" class="grid gap-4" @submit.prevent="requestEmergency">
        <FormField v-slot="{ id }" :label="t('platform.tenants.reason')" :hint="t('platform.tenants.reasonHint')" required :error="eaReason && eaReason.trim().length < 10 ? t('platform.tenants.reasonError') : null">
          <Textarea :id="id" v-model="eaReason" :rows="3" maxlength="1000" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('platform.tenants.hours')" :hint="t('platform.tenants.hoursHint')">
          <Input :id="id" v-model.number="eaHours" type="number" min="1" max="72" class="w-28" />
        </FormField>
      </form>
      <template #footer>
        <Button variant="ghost" @click="eaOpen = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="ea-form" variant="destructive" :loading="eaSaving" :disabled="!eaValid"><Siren />{{ t('platform.tenants.requestAndOpen') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
