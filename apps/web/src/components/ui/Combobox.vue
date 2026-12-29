<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { PopoverRoot, PopoverTrigger, ListboxRoot, ListboxContent, ListboxItem, ListboxFilter, ListboxGroup, ListboxGroupLabel } from 'reka-ui';
import { Check, ChevronsUpDown, Search, X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
import PopoverContent from './PopoverContent.vue';
import Spinner from './Spinner.vue';
import type { Option } from './types';

/**
 * Combobox pesquisável (único ou múltiplo). Filtra localmente por padrão; para busca remota
 * escute `@search` e passe `:filter="false"` atualizando `options`.
 */
const props = withDefaults(defineProps<{
  options: Option[]; multiple?: boolean; placeholder?: string; searchPlaceholder?: string; emptyText?: string; disabled?: boolean;
  class?: string; id?: string; filter?: boolean; loading?: boolean; clearable?: boolean; invalid?: boolean;
  /** rótulos conhecidos para valores selecionados que não estão em `options` (busca remota) */
  labels?: Record<string, string>;
}>(), { filter: true, placeholder: 'Selecione…', searchPlaceholder: 'Buscar…', emptyText: 'Nada encontrado' });
const model = defineModel<string | string[] | null | undefined>();
const emit = defineEmits<{ search: [q: string] }>();

const open = ref(false);
const term = ref('');
watch(term, (v) => emit('search', v));
watch(open, (o) => { if (!o) term.value = ''; });

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filtered = computed(() => (!props.filter || !term.value ? props.options : props.options.filter((o) => norm(`${o.label} ${o.description ?? ''}`).includes(norm(term.value)))));
const groups = computed(() => {
  const m = new Map<string, Option[]>();
  for (const o of filtered.value) {
    const g = o.group ?? '';
    if (!m.has(g)) m.set(g, []);
    m.get(g)!.push(o);
  }
  return [...m.entries()];
});

const labelOf = (v: string) => props.options.find((o) => o.value === v)?.label ?? props.labels?.[v] ?? v;
const selectedValues = computed<string[]>(() => (Array.isArray(model.value) ? model.value : model.value ? [model.value] : []));
const display = computed(() => {
  if (!selectedValues.value.length) return '';
  if (!props.multiple) return labelOf(selectedValues.value[0]);
  return selectedValues.value.length <= 2 ? selectedValues.value.map(labelOf).join(', ') : `${selectedValues.value.length} selecionados`;
});

const inner = computed({
  get: () => (props.multiple ? selectedValues.value : (model.value as string | undefined) ?? undefined),
  set: (v: any) => {
    model.value = v;
    if (!props.multiple) open.value = false;
  },
});
function clear(e: Event) {
  e.stopPropagation();
  model.value = props.multiple ? [] : null;
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger
      :id="id" :disabled="disabled"
      :aria-invalid="invalid || undefined"
      :class="cn('flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-left text-sm shadow-xs outline-none transition focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50', invalid && 'border-destructive', props.class)"
    >
      <span :class="cn('truncate', !display && 'text-muted-foreground')">{{ display || placeholder }}</span>
      <span class="flex items-center gap-1">
        <X v-if="clearable && selectedValues.length" class="size-3.5 opacity-50 hover:opacity-100" role="button" aria-label="Limpar" @click="clear" />
        <ChevronsUpDown class="size-4 shrink-0 opacity-50" />
      </span>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-[var(--reka-popover-trigger-width)] min-w-64 p-0">
      <ListboxRoot v-model="inner" :multiple="multiple" highlight-on-hover class="flex flex-col">
        <div class="flex items-center gap-2 border-b px-3">
          <Search class="size-4 shrink-0 text-muted-foreground" />
          <ListboxFilter v-model="term" auto-focus :placeholder="searchPlaceholder" class="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          <Spinner v-if="loading" />
        </div>
        <ListboxContent class="max-h-64 overflow-y-auto p-1 scrollbar-thin">
          <p v-if="!filtered.length" class="px-2 py-6 text-center text-sm text-muted-foreground">{{ emptyText }}</p>
          <ListboxGroup v-for="[g, items] in groups" :key="g">
            <ListboxGroupLabel v-if="g" class="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{{ g }}</ListboxGroupLabel>
            <ListboxItem
              v-for="o in items" :key="o.value" :value="o.value" :disabled="o.disabled"
              class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
            >
              <component :is="o.icon" v-if="o.icon" class="size-4 shrink-0 text-muted-foreground" />
              <div class="min-w-0 flex-1">
                <p class="truncate">{{ o.label }}</p>
                <p v-if="o.description" class="truncate text-xs text-muted-foreground">{{ o.description }}</p>
              </div>
              <Check v-if="selectedValues.includes(o.value)" class="size-4 shrink-0 text-primary" />
            </ListboxItem>
          </ListboxGroup>
        </ListboxContent>
      </ListboxRoot>
    </PopoverContent>
  </PopoverRoot>
</template>
