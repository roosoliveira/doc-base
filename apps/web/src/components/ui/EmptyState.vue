<script setup lang="ts">
import type { Component } from 'vue';
import { cn } from '@/lib/utils';
const props = defineProps<{ icon?: Component; title: string; description?: string; class?: string; compact?: boolean }>();
</script>

<template>
  <div :class="cn('flex flex-col items-center justify-center text-center', compact ? 'py-8 px-4' : 'py-16 px-6', props.class)">
    <div v-if="icon" class="relative mb-4">
      <div class="absolute inset-0 -m-3 rounded-full bg-primary-soft blur-xl" />
      <div class="relative flex size-12 items-center justify-center rounded-2xl border bg-card shadow-sm">
        <component :is="icon" class="size-5 text-primary" />
      </div>
    </div>
    <h3 class="text-[15px] font-semibold tracking-tight">{{ title }}</h3>
    <p v-if="description" class="mt-1.5 max-w-sm text-sm text-muted-foreground">{{ description }}</p>
    <div v-if="$slots.default" class="mt-5 flex flex-wrap items-center justify-center gap-2"><slot /></div>
  </div>
</template>
