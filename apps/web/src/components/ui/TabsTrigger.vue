<script setup lang="ts">
import { TabsTrigger } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = defineProps<{ value: string | number; class?: string; disabled?: boolean; variant?: 'pill' | 'underline' }>();
</script>

<template>
  <TabsTrigger
    :value="value" :disabled="disabled"
    :class="cn(
      'inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
      variant === 'underline'
        ? 'pb-2.5 pt-1 text-muted-foreground hover:text-foreground data-[state=active]:text-foreground'
        : 'h-7 rounded-md px-3 hover:text-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm',
      props.class,
    )"
  >
    <slot />
  </TabsTrigger>
</template>
