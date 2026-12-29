<script setup lang="ts">
import { computed } from 'vue';
import { AvatarRoot, AvatarImage, AvatarFallback } from 'reka-ui';
import { cn, initials, colorFor } from '@/lib/utils';

const props = withDefaults(defineProps<{ name?: string | null; src?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg'; color?: string; class?: string; ring?: boolean }>(), { size: 'md' });
const sizes = { xs: 'size-5 text-[9px]', sm: 'size-7 text-[11px]', md: 'size-8 text-xs', lg: 'size-11 text-sm' };
const bg = computed(() => props.color ?? colorFor(props.name ?? '?'));
</script>

<template>
  <AvatarRoot :class="cn('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none', sizes[size], ring && 'ring-2 ring-background', props.class)" :style="{ backgroundColor: bg }" :title="name ?? undefined">
    <AvatarImage v-if="src" :src="src" :alt="name ?? ''" class="size-full object-cover" />
    <AvatarFallback>{{ initials(name) }}</AvatarFallback>
  </AvatarRoot>
</template>
