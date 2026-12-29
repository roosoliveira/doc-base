<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { ChevronRight, Plus, FolderClosed, FolderOpen } from 'lucide-vue-next';
import { Skeleton, Tooltip } from '@/components/ui';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import { tenantApi, type TreeDoc } from '@/api';
import { qk, useTenantSlug } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useUiStore } from '@/stores/ui';
import { useSessionStore } from '@/stores/session';
import { cn } from '@/lib/utils';

const props = defineProps<{ spaceId: string }>();
const { t } = useI18n();
const route = useRoute();
const slug = useTenantSlug();
const nav = useTenantNav();
const ui = useUiStore();
const session = useSessionStore();

const tree = useQuery({
  queryKey: computed(() => qk.tree(slug.value, props.spaceId)),
  queryFn: () => tenantApi(slug.value).tree(props.spaceId),
  enabled: computed(() => !!props.spaceId),
});

const storageKey = computed(() => `docbase.tree.${props.spaceId}`);
const collapsed = ref<Set<string>>(new Set());
watch(storageKey, (k) => { collapsed.value = new Set(JSON.parse(localStorage.getItem(k) ?? '[]')); }, { immediate: true });
function toggle(id: string) {
  const s = new Set(collapsed.value);
  s.has(id) ? s.delete(id) : s.add(id);
  collapsed.value = s;
  localStorage.setItem(storageKey.value, JSON.stringify([...s]));
}

const activeSlug = computed(() => String(route.params.docSlug ?? ''));
const canEditSpace = computed(() => (tree.data.value?.space.level ?? 0) >= 2 && !session.emergency);
const overdue = (d: TreeDoc) => !!d.reviewDueAt && new Date(d.reviewDueAt) < new Date();

// abre a coleção do documento ativo
watch([activeSlug, () => tree.data.value], () => {
  const col = tree.data.value?.collections.find((c) => c.documents.some((d) => d.slug === activeSlug.value));
  if (col && collapsed.value.has(col.id)) toggle(col.id);
});
</script>

<template>
  <div class="grid grid-cols-1 gap-0.5">
    <template v-if="tree.isLoading.value">
      <Skeleton v-for="i in 6" :key="i" class="mx-2 my-1 h-5" :style="{ width: `${55 + ((i * 17) % 40)}%` }" />
    </template>
    <p v-else-if="tree.isError.value" class="px-3 py-2 text-xs text-destructive">{{ t('nav.treeError') }}</p>
    <template v-else-if="tree.data.value">
      <!-- documentos na raiz do espaço -->
      <RouterLink
        v-for="d in tree.data.value.documents" :key="d.id" :to="nav.doc(d.slug)"
        :class="cn('tree-item', activeSlug === d.slug && 'tree-item--active')"
      >
        <DocTypeIcon :icon="d.typeIcon" class="text-muted-foreground" />
        <span :class="cn('flex-1 truncate', !d.published && 'italic text-muted-foreground')">{{ d.title }}</span>
        <Tooltip v-if="overdue(d)" :content="t('doc.reviewOverdue')"><span class="size-1.5 rounded-full bg-red-500" /></Tooltip>
        <Tooltip v-else-if="d.hasDraft && d.level >= 2" :content="d.published ? t('doc.draftInProgress') : t('doc.neverPublished')"><span class="size-1.5 rounded-full bg-amber-500" /></Tooltip>
      </RouterLink>

      <div v-for="col in tree.data.value.collections" :key="col.id" class="mt-1">
        <div class="group flex items-center">
          <button type="button" class="tree-item flex-1 font-medium text-foreground/90" :aria-expanded="!collapsed.has(col.id)" @click="toggle(col.id)">
            <ChevronRight :class="cn('size-3.5 text-muted-foreground transition-transform', !collapsed.has(col.id) && 'rotate-90')" />
            <component :is="collapsed.has(col.id) ? FolderClosed : FolderOpen" class="size-4 text-muted-foreground" />
            <span class="flex-1 truncate text-left">{{ col.name }}</span>
            <span class="text-[11px] text-muted-foreground/70 group-hover:hidden">{{ col.documents.length || '' }}</span>
          </button>
          <Tooltip v-if="canEditSpace && col.level >= 2" :content="t('newDoc.inCollection')">
            <button type="button" class="mr-1 hidden rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground group-hover:block" :aria-label="t('newDoc.inCollection')" @click="ui.openNewDoc(spaceId, col.id)">
              <Plus class="size-3.5" />
            </button>
          </Tooltip>
        </div>
        <div v-show="!collapsed.has(col.id)" class="ml-[13px] grid grid-cols-1 gap-0.5 border-l pl-1.5">
          <RouterLink
            v-for="d in col.documents" :key="d.id" :to="nav.doc(d.slug)"
            :class="cn('tree-item', activeSlug === d.slug && 'tree-item--active')"
          >
            <DocTypeIcon :icon="d.typeIcon" class="text-muted-foreground" />
            <span :class="cn('flex-1 truncate', !d.published && 'italic text-muted-foreground')">{{ d.title }}</span>
            <Tooltip v-if="overdue(d)" :content="t('doc.reviewOverdue')"><span class="size-1.5 rounded-full bg-red-500" /></Tooltip>
            <Tooltip v-else-if="d.hasDraft && d.level >= 2" :content="d.published ? t('doc.draftInProgress') : t('doc.neverPublished')"><span class="size-1.5 rounded-full bg-amber-500" /></Tooltip>
          </RouterLink>
          <p v-if="!col.documents.length" class="px-2 py-1 text-xs text-muted-foreground/70">{{ t('nav.emptyCollection') }}</p>
        </div>
      </div>

      <p v-if="!tree.data.value.documents.length && !tree.data.value.collections.length" class="px-3 py-3 text-xs text-muted-foreground">{{ t('nav.emptySpace') }}</p>
    </template>
  </div>
</template>

<style scoped>
@reference '../../styles/main.css';
.tree-item {
  @apply flex min-h-[30px] items-center gap-2 rounded-md px-2 py-1 text-[13.5px] text-foreground/80 transition-colors hover:bg-accent hover:text-foreground;
}
.tree-item--active {
  @apply bg-primary-soft text-primary font-medium hover:bg-primary-soft hover:text-primary;
}
.tree-item--active :deep(svg) { @apply text-primary; }
</style>
