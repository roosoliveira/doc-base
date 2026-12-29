<script setup lang="ts">
import type { TocItem } from '#shared/types/site';

const props = defineProps<{ items: TocItem[] }>();
const activeId = ref<string | null>(null);
let observer: IntersectionObserver | null = null;

function observe() {
  observer?.disconnect();
  const els = props.items.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[];
  if (!els.length) return;
  const visible = new Map<string, boolean>();
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) visible.set(e.target.id, e.isIntersecting);
      const first = props.items.find((i) => visible.get(i.id));
      if (first) activeId.value = first.id;
    },
    { rootMargin: '-80px 0px -65% 0px' },
  );
  els.forEach((el) => observer!.observe(el));
}
onMounted(() => nextTick(observe));
watch(() => props.items, () => nextTick(observe));
onBeforeUnmount(() => observer?.disconnect());
function toTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
</script>

<template>
  <nav v-if="items.length" aria-label="Nesta página" class="text-sm">
    <p class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg)]">
      <AppIcon name="list" :size="14" /> Nesta página
    </p>
    <ul class="space-y-1 border-l border-[var(--border)]">
      <li v-for="i in items" :key="i.id">
        <a
          :href="`#${i.id}`"
          class="toc-link"
          :class="[{ active: activeId === i.id }, i.level === 3 ? 'pl-6' : 'pl-3']"
          >{{ i.text }}</a
        >
      </li>
    </ul>
    <a href="#top" class="mt-6 inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--fg)]" @click.prevent="toTop">
      Voltar ao topo ↑
    </a>
  </nav>
</template>
