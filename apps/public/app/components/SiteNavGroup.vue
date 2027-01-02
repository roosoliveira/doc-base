<script setup lang="ts">
import type { TreeCollectionNode } from '#shared/types/site';

/** Subcoleção no menu do site: grupo que abre/fecha, recuado a cada nível (D8.1) */
const props = defineProps<{ node: TreeCollectionNode; base: string; current?: string; openIds: Set<string> }>();
const emit = defineEmits<{ navigate: [] }>();
// começa aberto se estiver no caminho da página atual (vem pronto no SSR)
const open = ref(props.openIds.has(props.node.id));
watch(() => props.openIds, (s) => { if (s.has(props.node.id)) open.value = true; });
function isEmoji(s?: string | null) {
  return !!s && s.length <= 4 && /\p{Extended_Pictographic}/u.test(s);
}
</script>

<template>
  <li>
    <button type="button" class="nav-link w-full font-medium" :aria-expanded="open" @click="open = !open">
      <AppIcon name="chevron-right" :size="14" class="shrink-0 text-[var(--muted)] transition-transform" :class="{ 'rotate-90': open }" />
      <span class="truncate text-left">{{ node.name }}</span>
    </button>
    <ul v-show="open" class="ml-[13px] mt-0.5 space-y-0.5 border-l border-[var(--border)] pl-2">
      <SiteNavGroup
        v-for="c in node.children" :key="c.id" :node="c" :base="base" :current="current" :open-ids="openIds"
        @navigate="emit('navigate')"
      />
      <li v-for="d in node.documents" :key="d.id">
        <NuxtLink :to="`${base}/${d.slug}`" class="nav-link" :class="{ active: d.slug === current }" @click="emit('navigate')">
          <span v-if="isEmoji(d.typeIcon)" class="w-[15px] text-center text-[13px] leading-none">{{ d.typeIcon }}</span>
          <span class="truncate">{{ d.title }}</span>
        </NuxtLink>
      </li>
    </ul>
  </li>
</template>
