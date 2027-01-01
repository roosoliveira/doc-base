<script setup lang="ts" generic="V extends string">
import { computed } from 'vue';
import { SelectRoot, SelectTrigger, SelectValue, SelectPortal, SelectContent, SelectViewport, SelectItem, SelectItemText, SelectItemIndicator, SelectIcon } from 'reka-ui';
import { Check, ChevronDown } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
import type { Option } from './types';

/**
 * Select simples baseado em opções. `nullable` adiciona uma opção vazia (valor null) com `nullLabel`.
 */
const props = withDefaults(defineProps<{
  options: Option<V>[]; placeholder?: string; disabled?: boolean; class?: string; id?: string; nullable?: boolean; nullLabel?: string; size?: 'sm' | 'md'; invalid?: boolean;
}>(), { size: 'md' });
const model = defineModel<V | null | undefined>();
const NONE = '__none__';

const inner = computed({
  get: () => (model.value == null ? (props.nullable ? NONE : undefined) : model.value) as string | undefined,
  set: (v) => { model.value = (v === NONE ? null : v) as V | null; },
});
const selected = computed(() => props.options.find((o) => o.value === model.value));
</script>

<template>
  <SelectRoot v-model="inner" :disabled="disabled">
    <SelectTrigger
      :id="id"
      :aria-invalid="invalid || undefined"
      :class="cn(
        'flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-sm shadow-xs outline-none transition focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground [&>span]:truncate',
        size === 'sm' ? 'h-8' : 'h-9', invalid && 'border-destructive', props.class,
      )"
    >
      <SelectValue :placeholder="placeholder ?? 'Selecione…'">
        <span v-if="selected" class="flex min-w-0 items-center gap-2">
          <component :is="selected.icon" v-if="selected.icon" class="size-4 shrink-0 text-muted-foreground" /><span class="truncate">{{ selected.label }}</span>
        </span>
        <span v-else-if="nullable && model == null" class="text-muted-foreground">{{ nullLabel ?? '—' }}</span>
      </SelectValue>
      <SelectIcon as-child><ChevronDown class="size-4 shrink-0 opacity-50" /></SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent position="popper" :side-offset="4" class="z-[60] max-h-72 min-w-[var(--reka-select-trigger-width)] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg animate-in-fade">
        <SelectViewport class="p-1">
          <SelectItem v-if="nullable" :value="NONE" class="relative flex cursor-pointer select-none items-center rounded-md py-1.5 pl-8 pr-2 text-sm text-muted-foreground outline-none data-[highlighted]:bg-accent">
            <SelectItemIndicator class="absolute left-2 inline-flex"><Check class="size-4" /></SelectItemIndicator>
            <SelectItemText>{{ nullLabel ?? '—' }}</SelectItemText>
          </SelectItem>
          <SelectItem
            v-for="o in options" :key="o.value" :value="o.value" :disabled="o.disabled"
            class="relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 pl-8 pr-2 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
          >
            <SelectItemIndicator class="absolute left-2 inline-flex"><Check class="size-4" /></SelectItemIndicator>
            <component :is="o.icon" v-if="o.icon" class="size-4 text-muted-foreground" />
            <div class="min-w-0">
              <SelectItemText>{{ o.label }}</SelectItemText>
              <p v-if="o.description" class="text-xs text-muted-foreground">{{ o.description }}</p>
            </div>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
