<script setup lang="ts">
import { Label } from 'reka-ui';
import { cn } from '@/lib/utils';
const props = defineProps<{ for?: string; class?: string }>();
</script>

<template>
  <Label :for="props.for" :class="cn('text-sm font-medium leading-none select-none peer-disabled:opacity-50', props.class)"><slot /></Label>
</template>
