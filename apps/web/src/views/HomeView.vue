<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQueryClient } from '@tanstack/vue-query';
import {
  GitPullRequestArrow, CalendarClock, MessageSquareText, AtSign, FilePen, KeyRound, CheckCircle2, Sparkles, ArrowRight, Clock, PartyPopper, Check, X, CircleAlert,
} from 'lucide-vue-next';
import { Card, Badge, Button, Skeleton, EmptyState, Select, Tooltip } from '@/components/ui';
import SpaceIcon from '@/components/layout/SpaceIcon.vue';
import { usePending, useSpaces, useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useRecentDocs } from '@/composables/useRecentDocs';
import { useSessionStore } from '@/stores/session';
import { formatDate, relativeTime, renderMentions } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { SpaceRole } from '@/api';

const { t } = useI18n();
const session = useSessionStore();
const pending = usePending();
const spaces = useSpaces();
const nav = useTenantNav();
const apis = useApis();
const qc = useQueryClient();
const recents = useRecentDocs();

const p = computed(() => pending.data.value);
const refresh = () => qc.invalidateQueries({ queryKey: qk.pending(apis.slug.value) });
const total = computed(() => {
  const c = p.value?.counts;
  return c ? c.reviews + c.overdue + c.suggestions + c.mentions + c.accessRequests + (p.value?.drafts.length ?? 0) : 0;
});

const stats = computed(() => [
  { key: 'reviews', icon: GitPullRequestArrow, n: p.value?.counts.reviews ?? 0, label: t('pending.stats.reviews'), tone: 'text-primary bg-primary-soft' },
  { key: 'overdue', icon: CalendarClock, n: p.value?.counts.overdue ?? 0, label: t('pending.stats.overdue'), tone: 'text-red-600 bg-red-500/10' },
  { key: 'suggestions', icon: MessageSquareText, n: p.value?.counts.suggestions ?? 0, label: t('pending.stats.suggestions'), tone: 'text-sky-600 bg-sky-500/10' },
  { key: 'mentions', icon: AtSign, n: p.value?.counts.mentions ?? 0, label: t('pending.stats.mentions'), tone: 'text-violet-600 bg-violet-500/10' },
  { key: 'drafts', icon: FilePen, n: p.value?.drafts.length ?? 0, label: t('pending.stats.drafts'), tone: 'text-amber-600 bg-amber-500/10' },
]);

const busy = ref<string | null>(null);
async function confirmReview(id: string) {
  busy.value = id;
  try {
    const r = await apis.docs().confirmReview(id);
    toast.success(t('pending.reviewConfirmed', { date: formatDate(r.reviewDueAt) }));
    refresh();
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
async function markSeen(ids: string[]) {
  try {
    await apis.tenant().markMentionsSeen(ids);
    refresh();
  } catch (e) { toast.error(e); }
}
const roles = ref<Record<string, SpaceRole>>({});
async function decideAccess(id: string, approve: boolean) {
  busy.value = id;
  try {
    await apis.tenant().decideAccessRequest(id, approve, roles.value[id] ?? 'reader');
    toast.success(approve ? t('pending.access.approved') : t('pending.access.denied'));
    refresh();
  } catch (e) { toast.error(e); } finally { busy.value = null; }
}
const roleOptions = computed(() => (['reader', 'editor', 'approver'] as const).map((r) => ({ value: r, label: t(`roles.space.${r}`) })));
const greeting = computed(() => {
  const h = new Date().getHours();
  return h < 12 ? t('pending.goodMorning') : h < 18 ? t('pending.goodAfternoon') : t('pending.goodEvening');
});
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
    <header class="mb-8">
      <p class="text-sm text-muted-foreground">{{ session.tenant?.name }}</p>
      <h1 class="mt-1 text-2xl font-semibold tracking-tight">{{ greeting }}, {{ session.user?.name?.split(' ')[0] }}</h1>
      <p class="mt-1 text-sm text-muted-foreground">{{ t('pending.subtitle') }}</p>
    </header>

    <!-- estatísticas -->
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <template v-if="pending.isLoading.value"><Skeleton v-for="i in 5" :key="i" class="h-[84px] rounded-xl" /></template>
      <a v-for="s in stats" v-else :key="s.key" :href="`#p-${s.key}`" class="rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/30 hover:shadow-sm">
        <div class="flex items-center justify-between">
          <span :class="['flex size-8 items-center justify-center rounded-lg', s.tone]"><component :is="s.icon" class="size-4" /></span>
          <span class="text-2xl font-semibold tabular-nums">{{ s.n }}</span>
        </div>
        <p class="mt-2 text-xs font-medium text-muted-foreground">{{ s.label }}</p>
      </a>
    </div>

    <div class="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="grid min-w-0 grid-cols-1 content-start gap-6">
        <Card v-if="!pending.isLoading.value && total === 0" class="overflow-hidden">
          <EmptyState :icon="PartyPopper" :title="t('pending.allClear')" :description="t('pending.allClearDesc')" />
        </Card>

        <!-- Revisões aguardando minha decisão -->
        <Card v-if="p?.reviews.length" id="p-reviews" :title="t('pending.reviews.title')" :description="t('pending.reviews.desc')" :padded="false">
          <template #actions><Badge variant="primary">{{ p.reviews.length }}</Badge></template>
          <ul class="divide-y">
            <li v-for="r in p.reviews" :key="r.id">
              <RouterLink :to="nav.review(r.slug, r.language)" class="flex items-start gap-3 px-5 py-3.5 transition hover:bg-muted/40">
                <GitPullRequestArrow class="mt-0.5 size-4 text-primary" />
                <div class="min-w-0 flex-1">
                  <p class="flex flex-wrap items-center gap-2 font-medium">
                    <span class="truncate">{{ r.title }}</span>
                    <Badge v-if="r.aiProposed" variant="ai" size="sm"><Sparkles />{{ t('review.aiProposed') }}</Badge>
                    <Badge v-if="r.stepName" variant="outline" size="sm">{{ r.stepName }}</Badge>
                  </p>
                  <p v-if="r.changeNote" class="mt-0.5 line-clamp-1 text-sm text-muted-foreground">“{{ r.changeNote }}”</p>
                  <p class="mt-1 text-xs text-muted-foreground">{{ r.spaceName }} · {{ t('pending.reviews.by', { name: r.submittedByName ?? '—' }) }}</p>
                </div>
                <Badge :variant="r.waitingDays >= 3 ? 'warning' : 'secondary'" size="sm"><Clock />{{ t('pending.reviews.waiting', { n: r.waitingDays }) }}</Badge>
              </RouterLink>
            </li>
          </ul>
        </Card>

        <!-- Revisão periódica vencida -->
        <Card v-if="p?.overdue.length" id="p-overdue" :title="t('pending.overdue.title')" :description="t('pending.overdue.desc')" :padded="false">
          <ul class="divide-y">
            <li v-for="d in p.overdue" :key="d.id" class="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <CalendarClock class="size-4 text-red-500" />
              <div class="min-w-0 flex-1">
                <RouterLink :to="nav.doc(d.slug)" class="font-medium hover:underline">{{ d.title }}</RouterLink>
                <p class="text-xs text-muted-foreground">{{ d.spaceName }} · {{ t('pending.overdue.since', { date: formatDate(d.reviewDueAt) }) }}</p>
              </div>
              <Button size="xs" variant="outline" as-child><RouterLink :to="nav.edit(d.slug)">{{ t('doc.actions.edit') }}</RouterLink></Button>
              <Button size="xs" variant="soft" :loading="busy === d.id" @click="confirmReview(d.id)"><CheckCircle2 />{{ t('doc.confirmReview') }}</Button>
            </li>
          </ul>
        </Card>

        <!-- Sugestões -->
        <Card v-if="p?.suggestions.length" id="p-suggestions" :title="t('pending.suggestions.title')" :description="t('pending.suggestions.desc')" :padded="false">
          <ul class="divide-y">
            <li v-for="s in p.suggestions" :key="s.id">
              <RouterLink :to="{ ...nav.doc(s.slug), hash: '#sugestoes' }" class="flex items-start gap-3 px-5 py-3.5 transition hover:bg-muted/40">
                <MessageSquareText class="mt-0.5 size-4 text-sky-500" />
                <div class="min-w-0 flex-1">
                  <p class="font-medium">{{ s.title }}</p>
                  <p class="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{{ renderMentions(s.body) }}</p>
                  <p class="mt-1 text-xs text-muted-foreground">{{ s.authorName }} · {{ relativeTime(s.createdAt) }}</p>
                </div>
              </RouterLink>
            </li>
          </ul>
        </Card>

        <!-- Menções -->
        <Card v-if="p?.mentions.length" id="p-mentions" :title="t('pending.mentions.title')" :padded="false">
          <template #actions><Button size="xs" variant="ghost" @click="markSeen(p.mentions.map((m) => m.id))"><Check />{{ t('pending.mentions.markAll') }}</Button></template>
          <ul class="divide-y">
            <li v-for="m in p.mentions" :key="m.id" class="flex items-start gap-3 px-5 py-3.5">
              <AtSign class="mt-0.5 size-4 text-violet-500" />
              <RouterLink :to="m.kind === 'suggestion' ? nav.doc(m.slug) : nav.edit(m.slug)" class="min-w-0 flex-1" @click="markSeen([m.id])">
                <p class="font-medium hover:underline">{{ m.title }}</p>
                <p class="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{{ renderMentions(m.body) }}</p>
                <p class="mt-1 text-xs text-muted-foreground">{{ m.authorName }} · {{ relativeTime(m.createdAt) }}</p>
              </RouterLink>
              <Tooltip :content="t('pending.mentions.markSeen')">
                <Button size="icon-xs" variant="ghost" :aria-label="t('pending.mentions.markSeen')" @click="markSeen([m.id])"><Check /></Button>
              </Tooltip>
            </li>
          </ul>
        </Card>

        <!-- Meus rascunhos -->
        <Card v-if="p?.drafts.length" id="p-drafts" :title="t('pending.drafts.title')" :padded="false">
          <ul class="divide-y">
            <li v-for="d in p.drafts" :key="d.id">
              <RouterLink :to="d.state === 'in_review' ? nav.review(d.slug, d.language) : nav.edit(d.slug, d.language)" class="flex items-start gap-3 px-5 py-3.5 transition hover:bg-muted/40">
                <FilePen class="mt-0.5 size-4 text-amber-500" />
                <div class="min-w-0 flex-1">
                  <p class="flex flex-wrap items-center gap-2 font-medium">
                    {{ d.title }}
                    <Badge :variant="d.state === 'in_review' ? 'info' : d.rejectionComment ? 'destructive' : 'warning'" size="sm">
                      {{ d.state === 'in_review' ? t('states.in_review') : d.rejectionComment ? t('states.rejected') : t('states.draft') }}
                    </Badge>
                    <Badge v-if="d.language !== session.tenant?.defaultLanguage" variant="outline" size="sm">{{ d.language }}</Badge>
                  </p>
                  <p v-if="d.rejectionComment && d.state === 'draft'" class="mt-1.5 flex items-start gap-1.5 rounded-md bg-red-500/5 px-2 py-1.5 text-sm text-red-700 dark:text-red-400">
                    <CircleAlert class="mt-0.5 size-3.5 shrink-0" />“{{ d.rejectionComment }}”
                  </p>
                  <p class="mt-1 text-xs text-muted-foreground">{{ t('pending.drafts.updated', { when: relativeTime(d.updatedAt) }) }}</p>
                </div>
              </RouterLink>
            </li>
          </ul>
        </Card>

        <!-- Pedidos de acesso (admins) -->
        <Card v-if="p?.accessRequests.length" id="p-access" :title="t('pending.access.title')" :padded="false">
          <ul class="divide-y">
            <li v-for="r in p.accessRequests" :key="r.id" class="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <KeyRound class="size-4 text-muted-foreground" />
              <div class="min-w-0 flex-1">
                <p class="text-sm"><b class="font-medium">{{ r.userName }}</b> <span class="text-muted-foreground">({{ r.userEmail }})</span> → <b class="font-medium">{{ r.spaceName }}</b></p>
                <p v-if="r.message" class="mt-0.5 text-sm text-muted-foreground">“{{ r.message }}”</p>
                <p class="text-xs text-muted-foreground">{{ relativeTime(r.createdAt) }}</p>
              </div>
              <Select v-model="roles[r.id]" :options="roleOptions" size="sm" class="w-32" :placeholder="t('roles.space.reader')" />
              <Button size="xs" variant="ghost" :disabled="busy === r.id" @click="decideAccess(r.id, false)"><X />{{ t('pending.access.deny') }}</Button>
              <Button size="xs" :loading="busy === r.id" @click="decideAccess(r.id, true)"><Check />{{ t('pending.access.approve') }}</Button>
            </li>
          </ul>
        </Card>
      </div>

      <!-- lateral: espaços e recentes -->
      <aside class="grid min-w-0 grid-cols-1 content-start gap-6">
        <Card :title="t('pending.spaces')" :padded="false">
          <div v-if="spaces.isLoading.value" class="grid gap-2 p-4"><Skeleton v-for="i in 3" :key="i" class="h-10" /></div>
          <ul v-else class="p-2">
            <li v-for="s in (spaces.data.value ?? []).slice(0, 8)" :key="s.id">
              <RouterLink :to="nav.space(s.slug)" class="group flex items-center gap-3 rounded-lg px-3 py-2 transition hover:bg-accent">
                <SpaceIcon :icon="s.icon" :name="s.name" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ s.name }}</span>
                  <span class="block text-xs text-muted-foreground">{{ t('nav.docCount', { n: s.documentCount ?? 0 }) }}</span>
                </span>
                <ArrowRight class="size-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
              </RouterLink>
            </li>
            <li v-if="!spaces.data.value?.length" class="px-3 py-4 text-sm text-muted-foreground">{{ t('nav.noSpaces') }}</li>
          </ul>
          <template #footer>
            <Button variant="ghost" size="xs" as-child><RouterLink :to="nav.requestAccess()"><KeyRound />{{ t('access.requestMore') }}</RouterLink></Button>
          </template>
        </Card>
        <Card v-if="recents.items.value.length" :title="t('search.recent')" :padded="false">
          <ul class="p-2">
            <li v-for="d in recents.items.value" :key="d.slug">
              <RouterLink :to="nav.doc(d.slug)" class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition hover:bg-accent">
                <Clock class="size-4 shrink-0 text-muted-foreground" />
                <span class="min-w-0 flex-1 truncate">{{ d.title }}</span>
              </RouterLink>
            </li>
          </ul>
        </Card>
      </aside>
    </div>
  </div>
</template>
