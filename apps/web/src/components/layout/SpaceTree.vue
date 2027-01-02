<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { Skeleton } from '@/components/ui';
import SpaceTreeDoc from './SpaceTreeDoc.vue';
import SpaceTreeNode from './SpaceTreeNode.vue';
import { tenantApi } from '@/api';
import { qk, useTenantSlug } from '@/composables/useTenant';
import { useSessionStore } from '@/stores/session';
import { buildTree, ancestorIds } from '@/lib/collectionTree';

const props = defineProps<{ spaceId: string }>();
const { t } = useI18n();
const route = useRoute();
const slug = useTenantSlug();
const session = useSessionStore();

const tree = useQuery({
  queryKey: computed(() => qk.tree(slug.value, props.spaceId)),
  queryFn: () => tenantApi(slug.value).tree(props.spaceId),
  enabled: computed(() => !!props.spaceId),
});
const roots = computed(() => buildTree(tree.data.value?.collections ?? []));

// Coleções começam fechadas; o que o usuário abre fica salvo por Espaço
const storageKey = computed(() => `docbase.tree.open.${props.spaceId}`);
const expanded = ref<Set<string>>(new Set());
watch(storageKey, (k) => { expanded.value = new Set(JSON.parse(localStorage.getItem(k) ?? '[]')); }, { immediate: true });
function persist(s: Set<string>) {
  expanded.value = s;
  localStorage.setItem(storageKey.value, JSON.stringify([...s]));
}
function toggle(id: string) {
  const s = new Set(expanded.value);
  s.has(id) ? s.delete(id) : s.add(id);
  persist(s);
}

const activeSlug = computed(() => String(route.params.docSlug ?? ''));
const canEditSpace = computed(() => (tree.data.value?.space.level ?? 0) >= 2 && !session.emergency);

// abre o caminho até o documento ativo
watch([activeSlug, () => tree.data.value], () => {
  const cols = tree.data.value?.collections ?? [];
  const col = cols.find((c) => c.documents.some((d) => d.slug === activeSlug.value));
  if (!col) return;
  const path = [col.id, ...ancestorIds(cols, col.id)];
  if (path.every((id) => expanded.value.has(id))) return;
  persist(new Set([...expanded.value, ...path]));
}, { immediate: true });
</script>

<template>
  <div class="space-tree grid grid-cols-1 gap-0.5">
    <template v-if="tree.isLoading.value">
      <Skeleton v-for="i in 6" :key="i" class="mx-2 my-1 h-5" :style="{ width: `${55 + ((i * 17) % 40)}%` }" />
    </template>
    <p v-else-if="tree.isError.value" class="px-3 py-2 text-xs text-destructive">{{ t('nav.treeError') }}</p>
    <template v-else-if="tree.data.value">
      <!-- documentos na raiz do espaço -->
      <SpaceTreeDoc v-for="d in tree.data.value.documents" :key="d.id" :doc="d" :active="activeSlug === d.slug" />

      <SpaceTreeNode
        v-for="n in roots" :key="n.id" class="mt-1" :node="n" :space-id="spaceId" :expanded="expanded"
        :active-slug="activeSlug" :can-edit-space="canEditSpace" @toggle="toggle"
      />

      <p v-if="!tree.data.value.documents.length && !tree.data.value.collections.length" class="px-3 py-3 text-xs text-muted-foreground">{{ t('nav.emptySpace') }}</p>
    </template>
  </div>
</template>

<style>
@reference '../../styles/main.css';
/* sem scoped: vale para os nós recursivos (SpaceTreeNode/SpaceTreeDoc) */
.space-tree .tree-item {
  @apply flex min-h-[30px] items-center gap-2 rounded-md px-2 py-1 text-[13.5px] text-foreground/80 transition-colors hover:bg-accent hover:text-foreground;
}
.space-tree .tree-item--active {
  @apply bg-primary-soft text-primary font-medium hover:bg-primary-soft hover:text-primary;
}
.space-tree .tree-item--active svg { @apply text-primary; }
</style>
