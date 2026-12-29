<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Plug, Unplug, Sun, Moon, Monitor } from 'lucide-vue-next';
import { Card, FormField, Input, Button, Select, DataTable, Badge, Avatar, confirm, type Column } from '@/components/ui';
import PageHeader from '@/components/layout/PageHeader.vue';
import { meApi, type McpConnection } from '@/api';
import { useSessionStore } from '@/stores/session';
import { useUiStore, type ThemeMode } from '@/stores/ui';
import { UI_LOCALES, setLocale } from '@/i18n';
import { formatDateTime, relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

const { t, locale } = useI18n();
const session = useSessionStore();
const ui = useUiStore();
const qc = useQueryClient();

const name = ref(session.user?.name ?? '');
watch(() => session.user?.name, (n) => { if (n) name.value = n; });
const uiLocale = ref<string>(locale.value);
const saving = ref(false);

async function save() {
  saving.value = true;
  try {
    await meApi.update({ name: name.value.trim(), locale: uiLocale.value });
    setLocale(uiLocale.value);
    await session.fetchMe(true);
    toast.success(t('profile.saved'));
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}

const conns = useQuery({ queryKey: ['me', 'mcp-connections'], queryFn: meApi.mcpConnections });
const columns: Column<McpConnection>[] = [
  { key: 'clientName', label: t('profile.mcp.client'), sortable: true },
  { key: 'tenantName', label: t('profile.mcp.tenant'), sortable: true },
  { key: 'createdAt', label: t('profile.mcp.created'), sortable: true },
  { key: 'lastUsedAt', label: t('profile.mcp.lastUsed'), sortable: true },
];
async function revoke(c: McpConnection) {
  if (!(await confirm({ title: t('profile.mcp.revokeTitle', { name: c.clientName }), description: t('profile.mcp.revokeDesc'), confirmText: t('profile.mcp.revoke'), destructive: true }))) return;
  try {
    await meApi.revokeMcpConnection(c.id);
    toast.success(t('profile.mcp.revoked'));
    qc.invalidateQueries({ queryKey: ['me', 'mcp-connections'] });
  } catch (e) { toast.error(e); }
}
const themes: { v: ThemeMode; icon: typeof Sun; label: string }[] = [
  { v: 'light', icon: Sun, label: t('profile.themeLight') },
  { v: 'dark', icon: Moon, label: t('profile.themeDark') },
  { v: 'system', icon: Monitor, label: t('profile.themeSystem') },
];
</script>

<template>
  <div class="grid gap-6">
    <PageHeader :title="t('profile.title')" :description="t('profile.subtitle')" />
    <Card padded :title="t('profile.account')">
      <form class="grid gap-5 md:grid-cols-[auto_1fr]" @submit.prevent="save">
        <Avatar :name="session.user?.name" :src="session.user?.image" size="lg" class="md:row-span-3" />
        <div class="grid gap-4 sm:grid-cols-2">
          <FormField v-slot="{ id }" :label="t('auth.name')" required><Input :id="id" v-model="name" required /></FormField>
          <FormField v-slot="{ id }" :label="t('auth.email')"><Input :id="id" :model-value="session.user?.email" readonly class="bg-muted" /></FormField>
          <FormField v-slot="{ id }" :label="t('profile.language')">
            <Select :id="id" v-model="uiLocale" :options="UI_LOCALES.map((l) => ({ value: l.code, label: l.name }))" />
          </FormField>
          <FormField :label="t('profile.theme')">
            <div class="grid grid-cols-3 gap-2" role="radiogroup">
              <button
                v-for="th in themes" :key="th.v" type="button" role="radio" :aria-checked="ui.theme === th.v"
                :class="cn('flex h-9 items-center justify-center gap-1.5 rounded-lg border text-sm transition hover:bg-accent', ui.theme === th.v && 'border-primary bg-primary-soft text-primary')"
                @click="ui.theme = th.v"
              ><component :is="th.icon" class="size-4" />{{ th.label }}</button>
            </div>
          </FormField>
        </div>
        <div class="flex justify-end md:col-start-2"><Button type="submit" :loading="saving">{{ t('common.save') }}</Button></div>
      </form>
    </Card>

    <Card :title="t('profile.mcp.title')" :description="t('profile.mcp.subtitle')">
      <DataTable :columns="columns" :rows="conns.data.value" :loading="conns.isLoading.value" :empty-icon="Plug" :empty-title="t('profile.mcp.empty')" :empty-description="t('profile.mcp.emptyDesc')">
        <template #cell-clientName="{ row }"><span class="flex items-center gap-2 font-medium"><Plug class="size-4 text-primary" />{{ row.clientName }}</span></template>
        <template #cell-tenantName="{ row }"><Badge variant="outline">{{ row.tenantName }}</Badge></template>
        <template #cell-createdAt="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        <template #cell-lastUsedAt="{ row }">{{ row.lastUsedAt ? relativeTime(row.lastUsedAt) : t('profile.mcp.never') }}</template>
        <template #actions="{ row }"><Button variant="destructive-outline" size="xs" @click="revoke(row)"><Unplug />{{ t('profile.mcp.revoke') }}</Button></template>
      </DataTable>
    </Card>
  </div>
</template>
