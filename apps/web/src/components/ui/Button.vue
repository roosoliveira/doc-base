<script setup lang="ts">
import { Primitive, type PrimitiveProps } from 'reka-ui';
import { Loader2 } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
import { buttonVariants, type ButtonVariants } from './button';

interface Props extends PrimitiveProps {
  variant?: ButtonVariants['variant'];
  size?: ButtonVariants['size'];
  class?: string;
  loading?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
}
const props = withDefaults(defineProps<Props>(), { as: 'button', type: 'button' });
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    :type="as === 'button' ? type : undefined"
    :disabled="as === 'button' ? disabled || loading : undefined"
    :aria-disabled="disabled || loading || undefined"
    :aria-busy="loading || undefined"
    :class="cn(buttonVariants({ variant, size }), props.class)"
  >
    <Loader2 v-if="loading" class="animate-spin" />
    <slot />
  </Primitive>
</template>
