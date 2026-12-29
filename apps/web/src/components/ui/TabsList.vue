<script setup lang="ts">
import { TabsList, TabsIndicator } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = defineProps<{ class?: string; variant?: 'pill' | 'underline' }>();
</script>

<template>
  <TabsList
    :class="cn(
      'relative inline-flex items-center',
      variant === 'underline' ? 'gap-4 border-b w-full' : 'h-9 gap-1 rounded-lg bg-muted p-1 text-muted-foreground',
      props.class,
    )"
  >
    <slot />
    <TabsIndicator v-if="variant === 'underline'" class="absolute -bottom-px left-0 h-0.5 w-[--reka-tabs-indicator-size] translate-x-[--reka-tabs-indicator-position] rounded-full bg-primary transition-[width,transform] duration-200" />
  </TabsList>
</template>
