<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Plus, FolderClosed, FolderOpen } from 'lucide-vue-next';
import { Tooltip } from '@/components/ui';
import SpaceTreeDoc from './SpaceTreeDoc.vue';
import type { Collection, TreeDoc } from '@/api';
import type { Node } from '@/lib/collectionTree';
import { useUiStore } from '@/stores/ui';
import { cn } from '@/lib/utils';

type TreeCol = Collection & { documents: TreeDoc[] };
const props = defineProps<{ node: Node<TreeCol>; spaceId: string; expanded: Set<string>; activeSlug: string; canEditSpace: boolean }>();
const emit = defineEmits<{ toggle: [id: string] }>();
const { t } = useI18n();
const ui = useUiStore();

const open = computed(() => props.expanded.has(props.node.id));
/** documentos na subárvore (o contador mostra o total, não só o nível direto) */
const total = computed(() => {
  const count = (n: Node<TreeCol>): number => n.documents.length + n.children.reduce((s, c) => s + count(c), 0);
  return count(props.node);
});
</script>

<template>
  <div>
    <div class="group flex items-center">
      <button type="button" class="tree-item flex-1 font-medium text-foreground/90" :aria-expanded="open" @click="emit('toggle', node.id)">
        <ChevronRight :class="cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')" />
        <component :is="open ? FolderOpen : FolderClosed" class="size-4 shrink-0 text-muted-foreground" />
        <span class="flex-1 truncate text-left">{{ node.name }}</span>
        <span class="text-[11px] text-muted-foreground/70 group-hover:hidden">{{ total || '' }}</span>
      </button>
      <Tooltip v-if="canEditSpace && node.level >= 2" :content="t('newDoc.inCollection')">
        <button type="button" class="mr-1 hidden rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground group-hover:block" :aria-label="t('newDoc.inCollection')" @click="ui.openNewDoc(spaceId, node.id)">
          <Plus class="size-3.5" />
        </button>
      </Tooltip>
    </div>
    <div v-if="open" class="ml-[13px] grid grid-cols-1 gap-0.5 border-l pl-1.5">
      <SpaceTreeNode
        v-for="child in node.children" :key="child.id" :node="child" :space-id="spaceId" :expanded="expanded"
        :active-slug="activeSlug" :can-edit-space="canEditSpace" @toggle="(id) => emit('toggle', id)"
      />
      <SpaceTreeDoc v-for="d in node.documents" :key="d.id" :doc="d" :active="activeSlug === d.slug" />
      <p v-if="!node.documents.length && !node.children.length" class="px-2 py-1 text-xs text-muted-foreground/70">{{ t('nav.emptyCollection') }}</p>
    </div>
  </div>
</template>
