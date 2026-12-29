<script setup lang="ts">
import { DropdownMenuItem } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = defineProps<{ class?: string; destructive?: boolean; disabled?: boolean; asChild?: boolean }>();
const emit = defineEmits<{ select: [e: Event] }>();
</script>

<template>
  <DropdownMenuItem
    :disabled="disabled" :as-child="asChild"
    :class="cn(
      'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors data-[highlighted]:bg-accent data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
      destructive && 'text-destructive data-[highlighted]:bg-destructive/10 [&_svg]:text-destructive',
      props.class,
    )"
    @select="(e: Event) => emit('select', e)"
  >
    <slot />
  </DropdownMenuItem>
</template>
