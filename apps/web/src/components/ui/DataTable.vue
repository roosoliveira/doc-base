<script setup lang="ts" generic="R extends Record<string, any>">
import { computed, ref, watch, type Component } from 'vue';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, Inbox } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
import Skeleton from './Skeleton.vue';
import EmptyState from './EmptyState.vue';
import Input from './Input.vue';
import Button from './Button.vue';
import type { Column } from './types';

/**
 * Tabela de dados com busca, ordenação e paginação no cliente.
 * Células customizadas: <template #cell-<key>="{ row, value }">. Coluna de ações: <template #actions="{ row }">.
 * Barra de ferramentas extra: <template #toolbar>.
 */
const props = withDefaults(defineProps<{
  columns: Column<R>[]; rows: R[] | undefined; loading?: boolean; rowKey?: string; searchable?: boolean; searchPlaceholder?: string;
  pageSize?: number; emptyTitle?: string; emptyDescription?: string; emptyIcon?: Component; class?: string; clickable?: boolean;
}>(), { rowKey: 'id', pageSize: 25, searchPlaceholder: 'Filtrar…', emptyTitle: 'Nada por aqui ainda' });
const emit = defineEmits<{ rowClick: [row: R] }>();

const q = ref('');
const sortKey = ref<string | null>(null);
const sortDir = ref<1 | -1>(1);
const page = ref(0);
watch(q, () => { page.value = 0; });

const valueOf = (row: R, col: Column<R>) => (col.accessor ? col.accessor(row) : row[col.key]);
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const filtered = computed(() => {
  const rows = props.rows ?? [];
  if (!q.value) return rows;
  const n = norm(q.value);
  return rows.filter((r) => props.columns.some((c) => norm(valueOf(r, c)).includes(n)));
});
const sorted = computed(() => {
  if (!sortKey.value) return filtered.value;
  const col = props.columns.find((c) => c.key === sortKey.value)!;
  return [...filtered.value].sort((a, b) => {
    const va = valueOf(a, col), vb = valueOf(b, col);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR')) * sortDir.value;
  });
});
const pages = computed(() => Math.max(1, Math.ceil(sorted.value.length / props.pageSize)));
const visible = computed(() => sorted.value.slice(page.value * props.pageSize, (page.value + 1) * props.pageSize));

function toggleSort(c: Column<R>) {
  if (!c.sortable) return;
  if (sortKey.value === c.key) sortDir.value = sortDir.value === 1 ? -1 : 1;
  else { sortKey.value = c.key; sortDir.value = 1; }
}
const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
</script>

<template>
  <div :class="cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', props.class)">
    <div v-if="searchable || $slots.toolbar" class="flex flex-wrap items-center gap-2">
      <div v-if="searchable" class="relative w-full max-w-xs">
        <Search class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="q" :placeholder="searchPlaceholder" class="pl-8" />
      </div>
      <div class="ml-auto flex items-center gap-2"><slot name="toolbar" /></div>
    </div>
    <div class="relative overflow-x-auto rounded-xl border bg-card">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b bg-muted/40">
            <th
              v-for="c in columns" :key="c.key" scope="col" :style="c.width ? { width: c.width } : undefined"
              :class="cn('h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground', alignCls(c.align), c.sortable && 'cursor-pointer select-none hover:text-foreground', c.headerClass)"
              :aria-sort="sortKey === c.key ? (sortDir === 1 ? 'ascending' : 'descending') : undefined"
              @click="toggleSort(c)"
            >
              <span class="inline-flex items-center gap-1">
                {{ c.label }}
                <ArrowUp v-if="sortKey === c.key && sortDir === 1" class="size-3" />
                <ArrowDown v-else-if="sortKey === c.key" class="size-3" />
              </span>
            </th>
            <th v-if="$slots.actions" class="h-10 w-px px-4" scope="col"><span class="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-if="loading">
            <tr v-for="i in 4" :key="i" class="border-b last:border-0">
              <td v-for="c in columns" :key="c.key" class="px-4 py-3"><Skeleton class="h-4 w-3/4" /></td>
              <td v-if="$slots.actions" class="px-4 py-3" />
            </tr>
          </template>
          <tr
            v-for="row in visible" v-else :key="row[rowKey]"
            :class="cn('border-b transition-colors last:border-0 hover:bg-muted/40', clickable && 'cursor-pointer')"
            @click="clickable && emit('rowClick', row)"
          >
            <td v-for="c in columns" :key="c.key" :class="cn('px-4 py-3 align-middle', alignCls(c.align), c.class)">
              <slot :name="`cell-${c.key}`" :row="row" :value="valueOf(row, c)">{{ valueOf(row, c) ?? '—' }}</slot>
            </td>
            <td v-if="$slots.actions" class="px-4 py-2 text-right whitespace-nowrap" @click.stop><slot name="actions" :row="row" /></td>
          </tr>
        </tbody>
      </table>
      <EmptyState v-if="!loading && !sorted.length" compact :icon="emptyIcon ?? Inbox" :title="q ? 'Nenhum resultado para o filtro' : emptyTitle" :description="q ? undefined : emptyDescription">
        <slot name="empty" />
      </EmptyState>
    </div>
    <div v-if="pages > 1" class="flex items-center justify-end gap-2 text-sm text-muted-foreground">
      <span>{{ page + 1 }} / {{ pages }}</span>
      <Button variant="outline" size="icon-sm" :disabled="page === 0" aria-label="Página anterior" @click="page--"><ChevronLeft /></Button>
      <Button variant="outline" size="icon-sm" :disabled="page >= pages - 1" aria-label="Próxima página" @click="page++"><ChevronRight /></Button>
    </div>
  </div>
</template>
