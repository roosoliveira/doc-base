<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AlignLeft } from 'lucide-vue-next';
import type { TocItem } from '@/editor/extensions';
import { cn } from '@/lib/utils';

/** "Nesta página": índice gerado dos headings, com scroll-spy */
const props = defineProps<{ items: TocItem[] }>();
const { t } = useI18n();
const active = ref<string | null>(null);
let observer: IntersectionObserver | null = null;

watch(() => props.items, (items) => {
  observer?.disconnect();
  if (!items.length) return;
  const visible = new Map<string, number>();
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) visible.set(e.target.id, e.boundingClientRect.top);
      else visible.delete(e.target.id);
    }
    if (visible.size) {
      active.value = [...visible.entries()].sort((a, b) => a[1] - b[1])[0][0];
    }
  }, { rootMargin: '-72px 0px -65% 0px', threshold: [0, 1] });
  setTimeout(() => items.forEach((i) => { const el = document.getElementById(i.id); if (el) observer!.observe(el); }), 50);
  active.value = items[0]?.id ?? null;
}, { immediate: true });
onBeforeUnmount(() => observer?.disconnect());

function go(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
  history.replaceState(null, '', `#${id}`);
  active.value = id;
}
const minLevel = () => Math.min(...props.items.map((i) => i.level));
</script>

<template>
  <nav v-if="items.length > 1" :aria-label="t('doc.onThisPage')" class="text-[13px]">
    <p class="mb-3 flex items-center gap-2 font-semibold text-foreground"><AlignLeft class="size-3.5" />{{ t('doc.onThisPage') }}</p>
    <ul class="grid gap-0.5 border-l">
      <li v-for="i in items" :key="i.id">
        <a
          :href="`#${i.id}`"
          :class="cn('-ml-px block border-l-2 border-transparent py-1 pr-2 leading-snug text-muted-foreground transition-colors hover:text-foreground', active === i.id && 'border-primary font-medium text-primary hover:text-primary')"
          :style="{ paddingLeft: `${0.75 + (i.level - minLevel()) * 0.75}rem` }"
          @click.prevent="go(i.id)"
        >{{ i.text }}</a>
      </li>
    </ul>
  </nav>
</template>
