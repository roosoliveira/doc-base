<script setup lang="ts">
import { cn } from '@/lib/utils';

const props = defineProps<{ class?: string; invalid?: boolean; rows?: number }>();
const model = defineModel<string | null>();
</script>

<template>
  <textarea
    v-model="model"
    :rows="rows ?? 3"
    :aria-invalid="invalid || undefined"
    :class="cn(
      'flex w-full rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground/80 focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 resize-y min-h-16',
      invalid && 'border-destructive',
      props.class,
    )"
  />
</template>
