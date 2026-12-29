<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { CheckCircle2, XCircle, Send } from 'lucide-vue-next';
import type { Decision } from '@/api';
import { formatDateTime } from '@/lib/format';

defineProps<{ decisions: Decision[]; submittedAt?: string | null; steps?: { name: string }[] }>();
const { t } = useI18n();
</script>

<template>
  <ol class="relative grid gap-4 border-l pl-5">
    <li v-for="d in decisions" :key="d.id" class="relative">
      <span :class="['absolute -left-[29px] top-0.5 flex size-4.5 items-center justify-center rounded-full bg-background', d.decision === 'approve' ? 'text-emerald-600' : 'text-red-600']">
        <CheckCircle2 v-if="d.decision === 'approve'" class="size-4.5" /><XCircle v-else class="size-4.5" />
      </span>
      <p class="text-sm"><b class="font-medium">{{ d.userName }}</b> {{ d.decision === 'approve' ? t('review.approvedStep', { step: steps?.[d.step]?.name ?? d.step + 1 }) : t('review.rejectedStep', { step: steps?.[d.step]?.name ?? d.step + 1 }) }}
        <span v-if="d.round > 1" class="text-xs text-muted-foreground">· {{ t('review.round', { n: d.round }) }}</span></p>
      <p v-if="d.comment" class="mt-1 rounded-lg bg-muted/60 px-3 py-2 text-sm">“{{ d.comment }}”</p>
      <p class="mt-0.5 text-xs text-muted-foreground">{{ formatDateTime(d.createdAt) }}</p>
    </li>
    <li v-if="submittedAt" class="relative">
      <span class="absolute -left-[29px] top-0.5 flex size-4.5 items-center justify-center rounded-full bg-background text-primary"><Send class="size-4" /></span>
      <p class="text-sm">{{ t('review.submitted') }}</p>
      <p class="text-xs text-muted-foreground">{{ formatDateTime(submittedAt) }}</p>
    </li>
  </ol>
</template>
