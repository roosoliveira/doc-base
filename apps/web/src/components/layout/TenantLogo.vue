<script setup lang="ts">
import { ref } from 'vue';
import { imageSrc, type TenantTheme } from '@/api';
import { cn } from '@/lib/utils';

const props = withDefaults(defineProps<{ slug: string; name: string; theme?: TenantTheme | null; size?: 'sm' | 'md' | 'lg'; class?: string }>(), { size: 'md' });
const failed = ref(false);
const sizes = { sm: 'size-6 text-[11px] rounded-md', md: 'size-8 text-sm rounded-lg', lg: 'size-12 text-lg rounded-xl' };
</script>

<template>
  <span :class="cn('inline-flex shrink-0 items-center justify-center overflow-hidden font-bold text-white shadow-xs', sizes[size], props.class)" :style="{ backgroundColor: theme?.accentColor || '#4f46e5' }">
    <img v-if="theme?.logoImageId && !failed" :src="imageSrc(slug, theme.logoImageId)" :alt="name" class="size-full bg-white object-contain" @error="failed = true" />
    <template v-else>{{ name.slice(0, 1).toUpperCase() }}</template>
  </span>
</template>
