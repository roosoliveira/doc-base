<script setup lang="ts">
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, VisuallyHidden } from 'reka-ui';
import { cn } from '@/lib/utils';

/** Painel lateral (drawer) — usado pela navegação no mobile */
const props = withDefaults(defineProps<{ side?: 'left' | 'right'; title?: string; class?: string }>(), { side: 'left', title: 'Menu' });
const open = defineModel<boolean>('open', { default: false });
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/40 animate-overlay" />
      <DialogContent :class="cn('fixed inset-y-0 z-50 flex w-[85vw] max-w-xs flex-col border bg-background shadow-xl transition-transform focus:outline-none', side === 'left' ? 'left-0' : 'right-0', props.class)">
        <VisuallyHidden><DialogTitle>{{ title }}</DialogTitle><DialogDescription>{{ title }}</DialogDescription></VisuallyHidden>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
