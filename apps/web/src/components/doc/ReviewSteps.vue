<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Check, Circle, CircleDot } from 'lucide-vue-next';
import type { ReviewStep } from '@/api';
import { cn } from '@/lib/utils';

/** Stepper das Etapas da Política de Aprovação */
defineProps<{ steps: ReviewStep[]; vertical?: boolean }>();
const { t } = useI18n();
</script>

<template>
  <ol :class="cn('flex gap-3', vertical ? 'flex-col' : 'flex-col sm:flex-row sm:items-stretch')">
    <li
      v-for="s in steps" :key="s.index"
      :class="cn('relative flex flex-1 items-start gap-3 rounded-xl border p-3 transition',
        s.status === 'approved' && 'border-emerald-500/30 bg-emerald-500/5',
        s.status === 'current' && 'border-primary/40 bg-primary-soft ring-1 ring-primary/20',
        s.status === 'pending' && 'bg-card opacity-80')"
    >
      <span
        :class="cn('flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold',
          s.status === 'approved' && 'border-emerald-500 bg-emerald-500 text-white',
          s.status === 'current' && 'border-primary text-primary',
          s.status === 'pending' && 'border-border text-muted-foreground')"
      >
        <Check v-if="s.status === 'approved'" class="size-4" stroke-width="3" />
        <CircleDot v-else-if="s.status === 'current'" class="size-3.5" />
        <Circle v-else class="size-3" />
      </span>
      <div class="min-w-0">
        <p class="truncate text-sm font-medium">{{ s.index + 1 }}. {{ s.name }}</p>
        <p class="text-xs text-muted-foreground">{{ t('review.approvals', { n: s.approvals, min: s.minApprovals }) }}</p>
        <div class="mt-1.5 h-1 w-24 overflow-hidden rounded-full bg-muted">
          <div class="h-full rounded-full bg-emerald-500 transition-all" :style="{ width: `${Math.min(100, (s.approvals / Math.max(1, s.minApprovals)) * 100)}%` }" />
        </div>
      </div>
    </li>
  </ol>
</template>
