<script setup lang="ts">
import { PopoverPortal, PopoverContent } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = withDefaults(defineProps<{ align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom' | 'left' | 'right'; sideOffset?: number; class?: string }>(), { align: 'center', sideOffset: 6 });
</script>

<template>
  <PopoverPortal>
    <PopoverContent :align="align" :side="side" :side-offset="sideOffset" :class="cn('z-50 w-72 rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg outline-none animate-in-fade', props.class)">
      <slot />
    </PopoverContent>
  </PopoverPortal>
</template>
