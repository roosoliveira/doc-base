<script setup lang="ts">
import { computed } from 'vue';
import { cn, colorFor } from '@/lib/utils';
import { TYPE_ICONS } from '@/components/doc/typeIcons';

/** Ícone de Espaço: emoji, nome lucide conhecido ou inicial colorida */
const props = withDefaults(defineProps<{ icon?: string | null; name: string; size?: 'sm' | 'md' | 'lg'; class?: string }>(), { size: 'md' });
const isEmoji = computed(() => !!props.icon && /\p{Extended_Pictographic}/u.test(props.icon));
const lucide = computed(() => (props.icon ? TYPE_ICONS[props.icon] : undefined));
const sizes = { sm: 'size-5 text-[11px] rounded-md', md: 'size-7 text-sm rounded-lg', lg: 'size-12 text-xl rounded-xl' };
</script>

<template>
  <span
    :class="cn('inline-flex shrink-0 items-center justify-center font-semibold', sizes[size], !isEmoji && 'text-white', props.class)"
    :style="!isEmoji ? { backgroundColor: colorFor(name) } : undefined"
    aria-hidden="true"
  >
    <template v-if="isEmoji">{{ icon }}</template>
    <component :is="lucide" v-else-if="lucide" class="size-[60%]" />
    <template v-else>{{ name.slice(0, 1).toUpperCase() }}</template>
  </span>
</template>
