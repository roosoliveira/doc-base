<script setup lang="ts">
import type { SearchHit } from '#shared/types/site';
import { headingSlug } from '#shared/utils/slug';

const props = defineProps<{ base: string; siteQuery: Record<string, string> }>();

const q = ref('');
const open = ref(false);
const loading = ref(false);
const results = ref<SearchHit[]>([]);
const active = ref(0);
const input = ref<HTMLInputElement | null>(null);
const root = ref<HTMLElement | null>(null);
const isMac = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

function hitUrl(h: SearchHit) {
  // a API devolve o id exato do título (mesmo algoritmo do renderizador, com sufixo para repetidos);
  // trechos indexados antes da coluna `anchor` caem no palpite pelo último título
  const heading = h.headingPath.length > 1 ? h.headingPath[h.headingPath.length - 1] : undefined;
  const anchor = h.anchor ?? (heading ? headingSlug(heading) : null);
  return `${props.base}/${h.slug}${anchor ? `#${anchor}` : ''}`;
}

watch(q, (val) => {
  clearTimeout(timer);
  const term = val.trim();
  if (term.length < 2) {
    results.value = [];
    loading.value = false;
    return;
  }
  loading.value = true;
  timer = setTimeout(async () => {
    const my = ++seq;
    try {
      const r = await $fetch<SearchHit[]>('/api/_search', { query: { ...props.siteQuery, q: term } });
      if (my === seq) {
        results.value = r;
        active.value = 0;
      }
    } catch {
      if (my === seq) results.value = [];
    } finally {
      if (my === seq) loading.value = false;
    }
  }, 220);
});

function go(h?: SearchHit) {
  if (!h) return;
  open.value = false;
  q.value = '';
  input.value?.blur();
  navigateTo(hitUrl(h));
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    open.value = true;
    if (results.value.length) active.value = (active.value + 1) % results.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (results.value.length) active.value = (active.value - 1 + results.value.length) % results.value.length;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    go(results.value[active.value]);
  } else if (e.key === 'Escape') {
    open.value = false;
    input.value?.blur();
  }
}

watch(active, async () => {
  await nextTick();
  root.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
});

function globalKey(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    input.value?.focus();
    open.value = true;
  } else if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
    e.preventDefault();
    input.value?.focus();
  }
}
function outside(e: MouseEvent) {
  if (root.value && !root.value.contains(e.target as Node)) open.value = false;
}
onMounted(() => {
  isMac.value = /Mac|iPhone|iPad/.test(navigator.platform);
  window.addEventListener('keydown', globalKey);
  document.addEventListener('mousedown', outside);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', globalKey);
  document.removeEventListener('mousedown', outside);
  clearTimeout(timer);
});

const showPanel = computed(() => open.value && q.value.trim().length >= 2);
</script>

<template>
  <div ref="root" class="relative w-full">
    <div class="search-field">
      <AppIcon name="search" :size="16" class="text-[var(--muted)]" />
      <input
        ref="input"
        v-model="q"
        type="search"
        class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
        placeholder="Buscar na documentação…"
        aria-label="Buscar"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="showPanel"
        aria-controls="search-results"
        :aria-activedescendant="showPanel && results.length ? `search-hit-${active}` : undefined"
        autocomplete="off"
        @focus="open = true"
        @keydown="onKey"
      />
      <kbd class="kbd hidden sm:inline-flex">{{ isMac ? '⌘' : 'Ctrl' }} K</kbd>
    </div>

    <Transition name="pop">
      <div v-if="showPanel" id="search-results" class="search-panel" role="listbox">
        <div v-if="loading && !results.length" class="px-4 py-6 text-center text-sm text-[var(--muted)]">Buscando…</div>
        <div v-else-if="!results.length" class="px-4 py-6 text-center text-sm text-[var(--muted)]">
          Nenhum resultado para “{{ q.trim() }}”
        </div>
        <ul v-else class="max-h-[60vh] overflow-y-auto p-1.5">
          <li
            v-for="(h, i) in results"
            :id="`search-hit-${i}`"
            :key="`${h.slug}-${i}`"
            role="option"
            :aria-selected="i === active"
            :data-active="i === active"
            class="search-hit"
            @mouseenter="active = i"
            @mousedown.prevent="go(h)"
          >
            <div class="flex items-center gap-2 text-sm font-medium">
              <AppIcon :name="h.headingPath.length > 1 ? 'hash' : 'file'" :size="14" class="text-[var(--muted)]" />
              <span class="truncate">{{ h.title }}</span>
              <span v-if="h.headingPath.length > 1" class="truncate text-xs font-normal text-[var(--muted)]">
                › {{ h.headingPath.slice(1).join(' › ') }}
              </span>
              <AppIcon v-if="i === active" name="enter" :size="14" class="ml-auto text-[var(--accent)]" />
            </div>
            <p v-if="h.snippet" class="mt-0.5 line-clamp-2 pl-[22px] text-xs leading-relaxed text-[var(--muted)]">{{ h.snippet }}</p>
          </li>
        </ul>
        <div class="flex items-center gap-3 border-t border-[var(--border)] px-3 py-2 text-[11px] text-[var(--muted)]">
          <span><kbd class="kbd">↑</kbd> <kbd class="kbd">↓</kbd> navegar</span>
          <span><kbd class="kbd">↵</kbd> abrir</span>
          <span><kbd class="kbd">esc</kbd> fechar</span>
        </div>
      </div>
    </Transition>
  </div>
</template>
