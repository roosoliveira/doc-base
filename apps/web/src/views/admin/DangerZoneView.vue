<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { TriangleAlert, Trash2, CalendarClock, Download, Info } from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, Badge, confirm } from '@/components/ui';
import { useApis } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useSessionStore } from '@/stores/session';
import { formatDate } from '@/lib/format';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const router = useRouter();
const session = useSessionStore();
const busy = ref(false);

async function requestDeletion() {
  const tn = session.tenant;
  if (!tn) return;
  const ok = await confirm({
    title: t('admin.danger.confirmTitle', { name: tn.name }),
    description: t('admin.danger.confirmDesc'),
    confirmText: t('admin.danger.requestDeletion'),
    destructive: true,
    typeToConfirm: tn.slug,
  });
  if (!ok) return;
  busy.value = true;
  try {
    const r = await apis.admin().requestDeletion();
    toast.success(t('admin.danger.scheduled', { date: formatDate(r.purgeAt) }), t('admin.danger.scheduledDesc'));
    session.clearTenant();
    await session.fetchMe(true);
    router.push('/');
  } catch (e) { toast.error(e); } finally { busy.value = false; }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.danger')" :description="t('admin.desc.danger')" :icon="TriangleAlert" />
    <div class="grid gap-6">
      <Card :title="t('admin.danger.exportFirst')" :description="t('admin.danger.exportFirstDesc')">
        <template #actions><Button variant="outline" size="sm" as-child><RouterLink :to="nav.admin('importar-exportar')"><Download />{{ t('admin.danger.goExport') }}</RouterLink></Button></template>
        <div class="h-5" />
      </Card>

      <div class="rounded-xl border border-red-500/30 bg-card">
        <div class="flex flex-wrap items-start justify-between gap-4 p-5">
          <div class="min-w-0 max-w-xl">
            <h3 class="flex items-center gap-2 text-[15px] font-semibold text-red-700 dark:text-red-400"><Trash2 class="size-4" />{{ t('admin.danger.deleteTitle') }}</h3>
            <p class="mt-1 text-sm text-muted-foreground">{{ t('admin.danger.deleteDesc') }}</p>
            <ul class="mt-3 grid gap-1.5 text-sm">
              <li class="flex gap-2"><CalendarClock class="mt-0.5 size-4 shrink-0 text-muted-foreground" />{{ t('admin.danger.grace') }}</li>
              <li class="flex gap-2"><Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />{{ t('admin.danger.lockout') }}</li>
              <li class="flex gap-2"><Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />{{ t('admin.danger.cancelHow') }}</li>
            </ul>
          </div>
          <div class="flex flex-col items-end gap-2">
            <Badge v-if="session.tenant?.deletionScheduledAt" variant="destructive">{{ t('admin.danger.scheduledFor', { date: formatDate(session.tenant.deletionScheduledAt) }) }}</Badge>
            <Button variant="destructive" :loading="busy" :disabled="!session.isOwner || !!session.tenant?.deletionScheduledAt" @click="requestDeletion"><Trash2 />{{ t('admin.danger.requestDeletion') }}</Button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
