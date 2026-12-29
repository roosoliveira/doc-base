<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { GitPullRequestArrow, Sparkles, ArrowRight, FilePen } from 'lucide-vue-next';
import { Badge, Button, Skeleton, EmptyState } from '@/components/ui';
import ReviewSteps from '@/components/doc/ReviewSteps.vue';
import DecisionsTimeline from '@/components/doc/DecisionsTimeline.vue';
import { useTenantNav } from '@/composables/useTenantNav';
import type { ReviewStatus } from '@/api';

const props = defineProps<{ status: ReviewStatus | undefined; loading?: boolean; docSlug: string; lang?: string }>();
const { t } = useI18n();
const nav = useTenantNav();
const s = computed(() => (props.status && props.status.state !== 'none' ? props.status : null));
</script>

<template>
  <div>
    <div v-if="loading" class="grid gap-2"><Skeleton class="h-8" /><Skeleton class="h-24" /></div>
    <EmptyState v-else-if="!s" compact :icon="FilePen" :title="t('review.noneTitle')" :description="t('review.noneDesc')" />
    <div v-else class="grid gap-5">
      <div class="flex flex-wrap items-center gap-2">
        <Badge :variant="s.state === 'in_review' ? 'info' : 'warning'"><GitPullRequestArrow />{{ t(`states.${s.state}`) }}</Badge>
        <Badge v-if="s.aiProposed" variant="ai"><Sparkles />{{ t('review.aiProposed') }}</Badge>
        <Badge v-if="s.round > 0" variant="outline">{{ t('review.round', { n: s.round }) }}</Badge>
      </div>
      <div v-if="s.changeNote">
        <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('review.changeNote') }}</p>
        <p class="mt-1 text-sm">{{ s.changeNote }}</p>
      </div>
      <ReviewSteps v-if="s.steps.length" :steps="s.steps" vertical />
      <DecisionsTimeline v-if="s.decisions.length || s.submittedAt" :decisions="s.decisions" :submitted-at="s.state === 'in_review' ? s.submittedAt : null" :steps="s.steps" />
      <Button v-if="s.state === 'in_review'" variant="outline" size="sm" as-child><RouterLink :to="nav.review(docSlug, lang)">{{ t('review.open') }}<ArrowRight /></RouterLink></Button>
    </div>
  </div>
</template>
