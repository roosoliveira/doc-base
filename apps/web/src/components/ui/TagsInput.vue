<script setup lang="ts">
import { TagsInputRoot, TagsInputItem, TagsInputItemText, TagsInputItemDelete, TagsInputInput } from 'reka-ui';
import { X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
const props = defineProps<{ placeholder?: string; disabled?: boolean; class?: string; id?: string; max?: number }>();
const model = defineModel<string[]>({ default: () => [] });
</script>

<template>
  <TagsInputRoot
    v-model="model" :disabled="disabled" add-on-paste add-on-blur :delimiter="','" :max="max"
    :class="cn('flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2 py-1.5 text-sm shadow-xs focus-within:ring-[3px] focus-within:ring-ring/40', props.class)"
  >
    <TagsInputItem v-for="tag in model" :key="tag" :value="tag" class="inline-flex h-6 items-center gap-1 rounded-md bg-secondary pl-2 pr-1 text-xs font-medium data-[state=active]:ring-2 data-[state=active]:ring-ring">
      <TagsInputItemText />
      <TagsInputItemDelete class="rounded p-0.5 hover:bg-foreground/10" aria-label="Remover"><X class="size-3" /></TagsInputItemDelete>
    </TagsInputItem>
    <TagsInputInput :id="id" :placeholder="model.length ? '' : placeholder" class="min-w-20 flex-1 bg-transparent px-1 outline-none placeholder:text-muted-foreground" />
  </TagsInputRoot>
</template>
