<script setup lang="ts">
import { computed, ref, watch, nextTick, type Component } from 'vue';
import { Loader2 } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

export interface SuggestionItem { id: string; title: string; description?: string; icon?: Component; group?: string; [k: string]: unknown }

/** Lista flutuante usada pelo menu "/" e pelos links [[ / @ */
const props = defineProps<{ items: SuggestionItem[]; command: (item: SuggestionItem) => void; loading?: boolean; emptyText?: string; query?: string }>();
const index = ref(0);
const listEl = ref<HTMLElement | null>(null);
watch(() => props.items, () => { index.value = 0; });
watch(index, async () => {
  await nextTick();
  listEl.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
});
const groups = computed(() => {
  const out: { name: string; items: (SuggestionItem & { _i: number })[] }[] = [];
  props.items.forEach((it, i) => {
    const g = it.group ?? '';
    let grp = out.find((x) => x.name === g);
    if (!grp) out.push((grp = { name: g, items: [] }));
    grp.items.push({ ...it, _i: i });
  });
  return out;
});
function select(i: number) {
  const it = props.items[i];
  if (it) props.command(it);
}
function onKeyDown({ event }: { event: KeyboardEvent }) {
  if (!props.items.length) return false;
  if (event.key === 'ArrowDown') { index.value = (index.value + 1) % props.items.length; return true; }
  if (event.key === 'ArrowUp') { index.value = (index.value - 1 + props.items.length) % props.items.length; return true; }
  if (event.key === 'Enter' || event.key === 'Tab') { select(index.value); return true; }
  return false;
}
defineExpose({ onKeyDown });
</script>

<template>
  <div ref="listEl" class="max-h-80 w-72 overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-xl scrollbar-thin animate-in-fade" role="listbox">
    <div v-if="loading && !items.length" class="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"><Loader2 class="size-4 animate-spin" />…</div>
    <p v-else-if="!items.length" class="px-3 py-2 text-sm text-muted-foreground">{{ emptyText ?? '—' }}</p>
    <template v-for="g in groups" :key="g.name">
      <p v-if="g.name" class="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ g.name }}</p>
      <button
        v-for="it in g.items" :key="it.id" type="button" role="option" :aria-selected="it._i === index" :data-active="it._i === index"
        :class="cn('flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors', it._i === index ? 'bg-accent' : 'hover:bg-accent/60')"
        @mousedown.prevent="select(it._i)" @mouseenter="index = it._i"
      >
        <span v-if="it.icon" class="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background"><component :is="it.icon" class="size-4 text-muted-foreground" /></span>
        <span class="min-w-0">
          <span class="block truncate font-medium">{{ it.title }}</span>
          <span v-if="it.description" class="block truncate text-xs text-muted-foreground">{{ it.description }}</span>
        </span>
      </button>
    </template>
  </div>
</template>
