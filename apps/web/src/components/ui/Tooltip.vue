<script setup lang="ts">
import { TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'reka-ui';

/** Tooltip simples: <Tooltip content="..."><Button/></Tooltip>. Sem `content` renderiza apenas o slot. */
withDefaults(defineProps<{ content?: string | null; side?: 'top' | 'bottom' | 'left' | 'right'; delay?: number }>(), { side: 'top', delay: 300 });
</script>

<template>
  <TooltipRoot v-if="content" :delay-duration="delay">
    <TooltipTrigger as-child><slot /></TooltipTrigger>
    <TooltipPortal>
      <TooltipContent :side="side" :side-offset="6" class="z-[60] max-w-xs rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-md animate-in-fade">
        {{ content }}
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
  <slot v-else />
</template>
