<script setup lang="ts">
import { DropdownMenuPortal, DropdownMenuContent } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = withDefaults(defineProps<{ align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom' | 'left' | 'right'; sideOffset?: number; class?: string }>(), { align: 'end', sideOffset: 6 });
</script>

<template>
  <DropdownMenuPortal>
    <DropdownMenuContent
      :align="align" :side="side" :side-offset="sideOffset"
      :class="cn('z-50 min-w-48 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg animate-in-fade', props.class)"
    >
      <slot />
    </DropdownMenuContent>
  </DropdownMenuPortal>
</template>
