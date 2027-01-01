<script setup lang="ts">
import { useId } from 'vue';
import { cn } from '@/lib/utils';

/** Campo de formulário: rótulo + controle (slot recebe `id`) + dica/erro */
const props = defineProps<{ label?: string; hint?: string; error?: string | null; required?: boolean; class?: string; id?: string; inline?: boolean }>();
const autoId = useId();
const fieldId = props.id ?? `f-${autoId}`;
</script>

<template>
  <div :class="cn(inline ? 'flex items-center justify-between gap-4' : 'grid grid-cols-[minmax(0,1fr)] content-start gap-1.5', props.class)">
    <div v-if="label || $slots.label" :class="inline ? 'min-w-0' : ''">
      <label :for="fieldId" class="text-sm font-medium leading-none">
        <slot name="label">{{ label }}</slot>
        <span v-if="required" class="ml-0.5 text-destructive" aria-hidden="true">*</span>
      </label>
      <p v-if="inline && hint" class="mt-1 text-xs text-muted-foreground">{{ hint }}</p>
    </div>
    <slot :id="fieldId" :invalid="!!error" />
    <p v-if="error" class="text-xs font-medium text-destructive" role="alert">{{ error }}</p>
    <p v-else-if="hint && !inline" class="text-xs text-muted-foreground">{{ hint }}</p>
  </div>
</template>
