<script setup lang="ts">
import type { SiteTree, TreeCollectionNode } from '#shared/types/site';
import { collectionTree } from '#shared/utils/slug';

const props = defineProps<{ tree: SiteTree; base: string; current?: string }>();
const emit = defineEmits<{ navigate: [] }>();

const collapsed = ref<Record<string, boolean>>({});
function isEmoji(s?: string | null) {
  return !!s && s.length <= 4 && /\p{Extended_Pictographic}/u.test(s);
}
const homeActive = computed(() => !props.current);

// Coleções de topo viram seções; subcoleções, grupos recuados (D8.1)
const roots = computed(() => collectionTree(props.tree.collections) as TreeCollectionNode[]);
/** Coleções no caminho até a página atual — já abertas na renderização do servidor */
const openIds = computed(() => {
  const byId = new Map(props.tree.collections.map((c) => [c.id, c]));
  const col = props.tree.collections.find((c) => c.documents.some((d) => d.slug === props.current));
  const ids = new Set<string>();
  for (let cur = col; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) ids.add(cur.id);
  return ids;
});
</script>

<template>
  <nav aria-label="Navegação da documentação" class="text-sm">
    <NuxtLink :to="base || '/'" class="nav-link mb-3" :class="{ active: homeActive }" @click="emit('navigate')">
      <AppIcon name="book" :size="15" />
      <span>Início</span>
    </NuxtLink>

    <ul v-if="tree.documents.length" class="mb-5 space-y-0.5">
      <li v-for="d in tree.documents" :key="d.id">
        <NuxtLink :to="`${base}/${d.slug}`" class="nav-link" :class="{ active: d.slug === current }" @click="emit('navigate')">
          <span v-if="isEmoji(d.typeIcon)" class="w-[15px] text-center text-[13px] leading-none">{{ d.typeIcon }}</span>
          <span class="truncate">{{ d.title }}</span>
        </NuxtLink>
      </li>
    </ul>

    <div v-for="c in roots" :key="c.id" class="mb-5">
      <button
        type="button"
        class="nav-section"
        :aria-expanded="!collapsed[c.id]"
        @click="collapsed[c.id] = !collapsed[c.id]"
      >
        <span class="truncate">{{ c.name }}</span>
        <AppIcon name="chevron-down" :size="14" class="transition-transform" :class="{ '-rotate-90': collapsed[c.id] }" />
      </button>
      <ul v-show="!collapsed[c.id]" class="mt-1 space-y-0.5 border-l border-[var(--border)] pl-2">
        <SiteNavGroup
          v-for="sub in c.children" :key="sub.id" :node="sub" :base="base" :current="current" :open-ids="openIds"
          @navigate="emit('navigate')"
        />
        <li v-for="d in c.documents" :key="d.id">
          <NuxtLink :to="`${base}/${d.slug}`" class="nav-link" :class="{ active: d.slug === current }" @click="emit('navigate')">
            <span v-if="isEmoji(d.typeIcon)" class="w-[15px] text-center text-[13px] leading-none">{{ d.typeIcon }}</span>
            <span class="truncate">{{ d.title }}</span>
          </NuxtLink>
        </li>
        <li v-if="!c.documents.length && !c.children.length" class="px-2.5 py-1 text-xs text-[var(--muted)]">Nenhum documento publicado</li>
      </ul>
    </div>
  </nav>
</template>
