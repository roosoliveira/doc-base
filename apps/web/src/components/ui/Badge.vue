<script setup lang="ts">
import { computed } from 'vue';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive' | 'info' | 'ai' | 'primary';
const props = withDefaults(defineProps<{ variant?: BadgeVariant; class?: string; size?: 'sm' | 'md' }>(), { variant: 'secondary', size: 'md' });

const variants: Record<BadgeVariant, string> = {
  default: 'bg-foreground text-background border-transparent',
  primary: 'bg-primary-soft text-primary border-transparent',
  secondary: 'bg-secondary text-secondary-foreground border-transparent',
  outline: 'border-border text-foreground/80 bg-transparent',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  warning: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25',
  destructive: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  info: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20',
  ai: 'bg-gradient-to-r from-violet-500/15 to-fuchsia-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25',
};
const cls = computed(() => cn(
  'inline-flex items-center gap-1 rounded-md border font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0',
  props.size === 'sm' ? 'px-1.5 py-0 text-[11px] h-5' : 'px-2 py-0.5 text-xs h-6',
  variants[props.variant], props.class,
));
</script>

<template>
  <span :class="cls"><slot /></span>
</template>
