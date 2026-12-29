<script setup lang="ts">
import { cn } from '@/lib/utils';
const props = defineProps<{ title?: string; description?: string; class?: string; bodyClass?: string; /** adiciona p-5 ao corpo (opt-in) */ padded?: boolean; interactive?: boolean }>();
</script>

<template>
  <div
    :class="cn(
      'rounded-xl border bg-card text-card-foreground shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
      interactive && 'transition-all hover:shadow-md hover:-translate-y-px hover:border-primary/30',
      props.class,
    )"
  >
    <div v-if="title || $slots.header || $slots.actions" class="flex items-start justify-between gap-4 px-5 pt-5">
      <slot name="header">
        <div class="min-w-0">
          <h3 class="text-[15px] font-semibold leading-tight tracking-tight">{{ title }}</h3>
          <p v-if="description" class="mt-1 text-sm text-muted-foreground">{{ description }}</p>
        </div>
      </slot>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2"><slot name="actions" /></div>
    </div>
    <div :class="cn(padded && 'p-5', (title || $slots.header) && padded && 'pt-4', bodyClass)">
      <slot />
    </div>
    <div v-if="$slots.footer" class="flex items-center justify-end gap-2 border-t px-5 py-3 bg-muted/30 rounded-b-xl">
      <slot name="footer" />
    </div>
  </div>
</template>
