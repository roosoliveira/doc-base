<script setup lang="ts">
import { CheckboxRoot, CheckboxIndicator } from 'reka-ui';
import { Check } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
const props = defineProps<{ id?: string; disabled?: boolean; class?: string }>();
const model = defineModel<boolean>({ default: false });
</script>

<template>
  <CheckboxRoot
    :id="id" v-model="model" :disabled="disabled"
    :class="cn('peer inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-input bg-background shadow-xs transition focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground', props.class)"
  >
    <CheckboxIndicator><Check class="size-3" stroke-width="3" /></CheckboxIndicator>
  </CheckboxRoot>
</template>
