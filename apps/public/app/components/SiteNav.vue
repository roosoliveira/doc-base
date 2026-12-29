<script setup lang="ts">
import type { SiteTree } from '#shared/types/site';

const props = defineProps<{ tree: SiteTree; base: string; current?: string }>();
const emit = defineEmits<{ navigate: [] }>();

const collapsed = ref<Record<string, boolean>>({});
function isEmoji(s?: string | null) {
  return !!s && s.length <= 4 && /\p{Extended_Pictographic}/u.test(s);
}
const homeActive = computed(() => !props.current);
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

    <div v-for="c in tree.collections" :key="c.id" class="mb-5">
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
        <li v-for="d in c.documents" :key="d.id">
          <NuxtLink :to="`${base}/${d.slug}`" class="nav-link" :class="{ active: d.slug === current }" @click="emit('navigate')">
            <span v-if="isEmoji(d.typeIcon)" class="w-[15px] text-center text-[13px] leading-none">{{ d.typeIcon }}</span>
            <span class="truncate">{{ d.title }}</span>
          </NuxtLink>
        </li>
        <li v-if="!c.documents.length" class="px-2.5 py-1 text-xs text-[var(--muted)]">Nenhum documento publicado</li>
      </ul>
    </div>
  </nav>
</template>
