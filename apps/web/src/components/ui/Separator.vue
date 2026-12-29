<script setup lang="ts">
import { Separator } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = defineProps<{ orientation?: 'horizontal' | 'vertical'; class?: string }>();
</script>

<template>
  <Separator
    :orientation="orientation ?? 'horizontal'"
    :class="cn('shrink-0 bg-border', (orientation ?? 'horizontal') === 'horizontal' ? 'h-px w-full' : 'h-full w-px', props.class)"
  />
</template>
