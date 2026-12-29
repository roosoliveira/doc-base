<script setup lang="ts">
import { cn } from '@/lib/utils';

const props = defineProps<{ class?: string; invalid?: boolean }>();
const model = defineModel<string | number | null>();
</script>

<template>
  <input
    v-model="model"
    :aria-invalid="invalid || undefined"
    :class="cn(
      'flex h-9 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground/80 focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 file:border-0 file:bg-transparent file:text-sm file:font-medium',
      invalid && 'border-destructive focus-visible:ring-destructive/30',
      props.class,
    )"
  />
</template>
