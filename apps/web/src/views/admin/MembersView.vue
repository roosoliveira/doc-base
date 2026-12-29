<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Users, UserPlus, Trash2, Mail, Copy, Check, X, Clock } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, Input, FormField, Select, Dialog, DataTable, Avatar, Badge, confirm, type Column } from '@/components/ui';
import { useApis, useMembers, qk } from '@/composables/useTenant';
import { useSessionStore } from '@/stores/session';
import { formatDate, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Member, TenantRole, PendingInvitation } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const session = useSessionStore();
const members = useMembers();
const invitations = useQuery({ queryKey: computed(() => qk.invitations(apis.slug.value)), queryFn: () => apis.admin().invitations() });

const ROLES: TenantRole[] = ['owner', 'admin', 'member'];
/** Só o Owner concede/gerencia Owner e Admin */
const grantable = computed<TenantRole[]>(() => (session.isOwner ? ROLES : ['member']));
const roleOptions = (allowed: TenantRole[]) => allowed.map((r) => ({ value: r, label: t(`roles.tenant.${r}`), description: t(`admin.members.roleDesc.${r}`) }));
const canManage = (m: Member) => session.isOwner || m.role === 'member';
const isMe = (m: Member) => m.userId === session.user?.id;
const roleVariant = (r: TenantRole) => (r === 'owner' ? 'primary' : r === 'admin' ? 'info' : 'secondary');

const columns = computed<Column<Member>[]>(() => [
  { key: 'name', label: t('admin.members.person'), sortable: true, accessor: (m) => `${m.name} ${m.email}` },
  { key: 'role', label: t('admin.members.role'), sortable: true },
  { key: 'createdAt', label: t('admin.members.since'), sortable: true },
]);
const invColumns = computed<Column<PendingInvitation>[]>(() => [
  { key: 'email', label: t('admin.members.email'), sortable: true },
  { key: 'role', label: t('admin.members.role') },
  { key: 'createdAt', label: t('admin.members.invitedAt') },
  { key: 'expiresAt', label: t('admin.members.expires') },
]);

const refresh = () => {
  qc.invalidateQueries({ queryKey: qk.members(apis.slug.value) });
  qc.invalidateQueries({ queryKey: qk.invitations(apis.slug.value) });
};

async function changeRole(m: Member, role: TenantRole | null | undefined) {
  if (!role || role === m.role) return;
  if (isMe(m) && m.role === 'owner' && !(await confirm({ title: t('admin.members.demoteSelfTitle'), description: t('admin.members.demoteSelfDesc'), confirmText: t('common.confirm'), destructive: true }))) return;
  try {
    await apis.admin().updateMember(m.userId, role);
    toast.success(t('admin.members.roleChanged', { name: m.name, role: t(`roles.tenant.${role}`) }));
    refresh();
  } catch (e) { toast.error(e); refresh(); }
}
async function remove(m: Member) {
  if (!(await confirm({ title: t('admin.members.removeTitle', { name: m.name }), description: t('admin.members.removeDesc'), confirmText: t('common.remove'), destructive: true }))) return;
  try { await apis.admin().removeMember(m.userId); toast.success(t('admin.members.removed')); refresh(); } catch (e) { toast.error(e); }
}
async function revoke(i: PendingInvitation) {
  if (!(await confirm({ title: t('admin.members.revokeTitle'), description: t('admin.members.revokeDesc', { email: i.email }), confirmText: t('admin.members.revoke'), destructive: true }))) return;
  try { await apis.admin().revokeInvitation(i.id); toast.success(t('admin.members.revoked')); refresh(); } catch (e) { toast.error(e); }
}

// convite
const inviteOpen = ref(false);
const email = ref('');
const role = ref<TenantRole | null>('member');
const sending = ref(false);
const devLink = ref<string | null>(null);
const copied = ref(false);
const emailError = computed(() => (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value) ? t('admin.members.emailError') : null));
function openInvite() { email.value = ''; role.value = 'member'; devLink.value = null; inviteOpen.value = true; }
async function sendInvite() {
  if (!email.value || emailError.value || !role.value) return;
  sending.value = true;
  try {
    const r = await apis.admin().invite(email.value.trim(), role.value);
    toast.success(t('admin.members.invited', { email: r.email }));
    refresh();
    if (r.devToken) devLink.value = `${window.location.origin}/convite/${r.devToken}`;
    else inviteOpen.value = false;
  } catch (e) { toast.error(e); } finally { sending.value = false; }
}
async function copy(text: string) {
  await navigator.clipboard.writeText(text);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 1500);
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.members')" :description="t('admin.desc.members')" :icon="Users">
      <template #actions><Button @click="openInvite"><UserPlus />{{ t('admin.members.invite') }}</Button></template>
    </PageHeader>

    <div class="grid grid-cols-[minmax(0,1fr)] gap-8">
      <DataTable :columns="columns" :rows="members.data.value" :loading="members.isLoading.value" row-key="userId" searchable :search-placeholder="t('admin.members.search')">
        <template #cell-name="{ row }">
          <div class="flex items-center gap-3">
            <Avatar :name="row.name" :src="row.image" size="sm" />
            <div class="min-w-0">
              <p class="truncate font-medium">{{ row.name }} <span v-if="isMe(row)" class="text-xs font-normal text-muted-foreground">({{ t('admin.members.you') }})</span></p>
              <p class="truncate text-xs text-muted-foreground">{{ row.email }}</p>
            </div>
          </div>
        </template>
        <template #cell-role="{ row }">
          <Select v-if="canManage(row)" :model-value="row.role" :options="roleOptions(grantable.includes(row.role) ? grantable : [row.role, ...grantable])" size="sm" class="w-40" :aria-label="t('admin.members.role')" @update:model-value="changeRole(row, $event)" />
          <Badge v-else :variant="roleVariant(row.role)">{{ t(`roles.tenant.${row.role}`) }}</Badge>
        </template>
        <template #cell-createdAt="{ row }"><span class="whitespace-nowrap text-muted-foreground">{{ formatDate(row.createdAt) }}</span></template>
        <template #actions="{ row }">
          <Button v-if="canManage(row) && !isMe(row)" size="icon-sm" variant="ghost" :aria-label="t('common.remove')" @click="remove(row)"><Trash2 /></Button>
        </template>
      </DataTable>

      <section>
        <h2 class="mb-3 flex items-center gap-2 text-sm font-semibold"><Mail class="size-4 text-muted-foreground" />{{ t('admin.members.pending') }}
          <Badge v-if="invitations.data.value?.length" size="sm">{{ invitations.data.value.length }}</Badge>
        </h2>
        <DataTable :columns="invColumns" :rows="invitations.data.value" :loading="invitations.isLoading.value" :empty-title="t('admin.members.noPending')" :empty-icon="Mail">
          <template #cell-email="{ row }"><span class="font-medium">{{ row.email }}</span></template>
          <template #cell-role="{ row }"><Badge :variant="roleVariant(row.role)" size="sm">{{ t(`roles.tenant.${row.role}`) }}</Badge></template>
          <template #cell-createdAt="{ row }"><span class="whitespace-nowrap text-muted-foreground">{{ relativeTime(row.createdAt) }}</span></template>
          <template #cell-expiresAt="{ row }">
            <Badge :variant="new Date(row.expiresAt) < new Date() ? 'destructive' : 'outline'" size="sm"><Clock />{{ formatDate(row.expiresAt) }}</Badge>
          </template>
          <template #actions="{ row }">
            <Button v-if="session.isOwner || row.role === 'member'" size="xs" variant="ghost" @click="revoke(row)"><X />{{ t('admin.members.revoke') }}</Button>
          </template>
        </DataTable>
      </section>
    </div>

    <Dialog v-model:open="inviteOpen" :title="t('admin.members.inviteTitle')" :description="t('admin.members.inviteDesc')">
      <form v-if="!devLink" id="invite-form" class="grid gap-4" @submit.prevent="sendInvite">
        <FormField v-slot="{ id }" :label="t('admin.members.email')" :error="emailError" required>
          <Input :id="id" v-model="email" type="email" autocomplete="off" placeholder="nome@empresa.com" autofocus />
        </FormField>
        <FormField v-slot="{ id }" :label="t('admin.members.role')" :hint="session.isOwner ? undefined : t('admin.members.onlyOwnerGrants')">
          <Select :id="id" v-model="role" :options="roleOptions(grantable)" />
        </FormField>
      </form>
      <div v-else class="grid gap-3">
        <div class="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
          <p class="font-medium">{{ t('admin.members.devLinkTitle') }}</p>
          <p class="mt-0.5 text-muted-foreground">{{ t('admin.members.devLinkDesc') }}</p>
        </div>
        <div class="flex gap-2">
          <Input :model-value="devLink" readonly class="font-mono text-xs" @focus="($event.target as HTMLInputElement).select()" />
          <Button variant="outline" size="icon" :aria-label="t('admin.common.copy')" @click="copy(devLink)"><Check v-if="copied" /><Copy v-else /></Button>
        </div>
      </div>
      <template #footer>
        <template v-if="!devLink">
          <Button variant="ghost" @click="inviteOpen = false">{{ t('common.cancel') }}</Button>
          <Button type="submit" form="invite-form" :loading="sending" :disabled="!email || !!emailError"><UserPlus />{{ t('admin.members.sendInvite') }}</Button>
        </template>
        <Button v-else @click="inviteOpen = false">{{ t('common.close') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
