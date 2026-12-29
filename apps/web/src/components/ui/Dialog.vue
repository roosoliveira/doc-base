<script setup lang="ts">
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose, DialogTrigger, VisuallyHidden } from 'reka-ui';
import { X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

/**
 * Diálogo modal. Uso: <Dialog v-model:open="x" title="..." description="..."> corpo <template #footer>botões</template></Dialog>
 * Slot #trigger opcional (asChild).
 */
const props = withDefaults(defineProps<{ title?: string; description?: string; size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'; class?: string; bodyClass?: string; hideClose?: boolean; preventOutside?: boolean }>(), { size: 'md' });
const open = defineModel<boolean>('open', { default: false });
const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', '2xl': 'max-w-6xl' };
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger v-if="$slots.trigger" as-child><slot name="trigger" /></DialogTrigger>
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] animate-overlay" />
      <DialogContent
        :class="cn('fixed left-1/2 top-[8vh] z-50 flex max-h-[84vh] w-[calc(100vw-2rem)] -translate-x-1/2 flex-col rounded-xl border bg-popover text-popover-foreground shadow-2xl animate-in-fade focus:outline-none', sizes[size], props.class)"
        @interact-outside="(e: Event) => preventOutside && e.preventDefault()"
      >
        <div v-if="title || $slots.header" class="flex items-start justify-between gap-4 px-6 pt-5 pb-1">
          <slot name="header">
            <div class="min-w-0">
              <DialogTitle class="text-base font-semibold tracking-tight">{{ title }}</DialogTitle>
              <DialogDescription v-if="description" class="mt-1 text-sm text-muted-foreground">{{ description }}</DialogDescription>
              <VisuallyHidden v-else><DialogDescription>{{ title }}</DialogDescription></VisuallyHidden>
            </div>
          </slot>
        </div>
        <VisuallyHidden v-else><DialogTitle>Diálogo</DialogTitle><DialogDescription>Diálogo</DialogDescription></VisuallyHidden>
        <div :class="cn('min-h-0 flex-1 overflow-y-auto px-6 py-4 scrollbar-thin', bodyClass)"><slot /></div>
        <div v-if="$slots.footer" class="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-3 rounded-b-xl"><slot name="footer" /></div>
        <DialogClose v-if="!hideClose" class="absolute right-3.5 top-3.5 rounded-md p-1 text-muted-foreground opacity-70 transition hover:bg-accent hover:opacity-100" aria-label="Fechar">
          <X class="size-4" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
