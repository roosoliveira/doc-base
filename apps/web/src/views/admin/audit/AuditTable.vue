<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, UserRound, Bot, ShieldHalf, Cog, Ghost } from 'lucide-vue-next';
import { Badge, Skeleton, EmptyState } from '@/components/ui';
import { formatDateTime, relativeTime } from '@/lib/format';
import { ScrollText } from 'lucide-vue-next';
import type { AuditEvent } from '@/api';

/** Tabela de Eventos de Auditoria com detalhe expansível (dados JSON) */
/** showTenant: coluna Empresa (auditoria da Plataforma, que traz tenantName/tenantSlug em cada Evento) */
defineProps<{ rows: AuditEvent[]; loading?: boolean; showTenant?: boolean }>();
const { t } = useI18n();
const open = ref<Record<number, boolean>>({});
const ICON: Record<string, unknown> = { user: UserRound, service_account: Bot, super_admin: ShieldHalf, system: Cog, anonymous: Ghost };
const variantFor = (action: string) => (
  /deleted|removed|revoked|suspended|deletion|rejected|denied|disabled/.test(action) ? 'destructive'
    : /emergency/.test(action) ? 'warning'
      : /created|published|approved|enabled|joined|invited|reactivated/.test(action) ? 'success'
        : /^mcp\./.test(action) ? 'ai' : 'secondary'
);
const hasData = (e: AuditEvent) => !!e.data && Object.keys(e.data).length > 0;
</script>

<template>
  <div class="relative overflow-x-auto rounded-xl border bg-card">
    <table class="w-full text-sm">
      <thead>
        <tr class="border-b bg-muted/40 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <th class="h-10 w-8 px-3" />
          <th class="h-10 px-3">{{ t('admin.audit.when') }}</th>
          <th class="h-10 px-3">{{ t('admin.audit.actor') }}</th>
          <th class="h-10 px-3">{{ t('admin.audit.action') }}</th>
          <th class="h-10 px-3">{{ t('admin.audit.resource') }}</th>
          <th v-if="showTenant" class="h-10 px-3">{{ t('platform.audit.tenant') }}</th>
          <th class="h-10 px-3">IP</th>
        </tr>
      </thead>
      <tbody>
        <template v-if="loading && !rows.length">
          <tr v-for="i in 5" :key="i" class="border-b"><td :colspan="showTenant ? 7 : 6" class="px-3 py-3"><Skeleton class="h-4" /></td></tr>
        </template>
        <template v-for="e in rows" :key="e.id">
          <tr class="border-b transition-colors hover:bg-muted/40" :class="hasData(e) && 'cursor-pointer'" @click="hasData(e) && (open[e.id] = !open[e.id])">
            <td class="px-3 py-2.5"><ChevronRight v-if="hasData(e)" class="size-3.5 text-muted-foreground transition-transform" :class="open[e.id] && 'rotate-90'" /></td>
            <td class="whitespace-nowrap px-3 py-2.5" :title="formatDateTime(e.createdAt)">
              <span>{{ formatDateTime(e.createdAt) }}</span>
              <span class="block text-xs text-muted-foreground">{{ relativeTime(e.createdAt) }}</span>
            </td>
            <td class="px-3 py-2.5">
              <span class="inline-flex items-center gap-1.5">
                <component :is="ICON[e.actorType] ?? UserRound" class="size-3.5 text-muted-foreground" />
                <span>{{ e.actorName ?? (e.actorId ? e.actorId.slice(0, 8) : t(`admin.audit.actorTypes.${e.actorType}`)) }}</span>
              </span>
              <span v-if="e.actorType !== 'user'" class="block text-xs text-muted-foreground">{{ t(`admin.audit.actorTypes.${e.actorType}`) }}</span>
            </td>
            <td class="px-3 py-2.5"><Badge :variant="variantFor(e.action)" size="sm" class="font-mono">{{ e.action }}</Badge></td>
            <td class="px-3 py-2.5 text-xs text-muted-foreground">
              <template v-if="e.resourceType">{{ e.resourceType }}<code v-if="e.resourceId" class="ml-1">{{ e.resourceId.slice(0, 8) }}</code></template>
              <template v-else>—</template>
            </td>
            <td v-if="showTenant" class="px-3 py-2.5 text-xs">
              <template v-if="e.tenantId">
                <span class="block font-medium">{{ e.tenantName ?? e.tenantId.slice(0, 8) }}</span>
                <span v-if="e.tenantSlug" class="block text-muted-foreground">/t/{{ e.tenantSlug }}</span>
              </template>
              <Badge v-else variant="outline" size="sm">{{ t('platform.audit.platform') }}</Badge>
            </td>
            <td class="px-3 py-2.5 font-mono text-xs text-muted-foreground">{{ e.ip ?? '—' }}</td>
          </tr>
          <tr v-if="open[e.id]" class="border-b bg-muted/20">
            <td />
            <td :colspan="showTenant ? 6 : 5" class="px-3 py-3">
              <pre class="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-3 text-xs">{{ JSON.stringify(e.data, null, 2) }}</pre>
              <p v-if="e.resourceId" class="mt-2 text-xs text-muted-foreground">{{ t('admin.audit.resourceId') }}: <code>{{ e.resourceId }}</code></p>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <EmptyState v-if="!loading && !rows.length" compact :icon="ScrollText" :title="t('admin.audit.empty')" :description="t('admin.audit.emptyDesc')" />
  </div>
</template>
