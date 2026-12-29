<script setup lang="ts">
import { computed } from 'vue';
import { cn } from '@/lib/utils';
import { TYPE_ICONS, DEFAULT_TYPE_ICON } from './typeIcons';

const props = defineProps<{ icon?: string | null; class?: string }>();
const comp = computed(() => (props.icon && TYPE_ICONS[props.icon]) || DEFAULT_TYPE_ICON);
</script>

<template>
  <component :is="comp" :class="cn('size-4 shrink-0', props.class)" aria-hidden="true" />
</template>
