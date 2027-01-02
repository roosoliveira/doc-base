<script setup lang="ts">
import { computed } from 'vue';
import { Combobox } from '@/components/ui';
import type { Collection } from '@/api';
import { buildTree, flatten } from '@/lib/collectionTree';

/**
 * Escolha de Coleção de destino (D8.1): árvore em pré-ordem, rótulo com o caminho completo
 * e busca. Vazio = raiz do Espaço (`nullLabel`). `minLevel` filtra pelo papel (2 = Editor+).
 */
const props = withDefaults(defineProps<{
  collections: Collection[]; id?: string; nullLabel: string; minLevel?: number; disabled?: boolean;
  /** ids que não podem ser escolhidos (ex.: a própria subárvore ao mover) */
  exclude?: Set<string>; searchPlaceholder?: string; emptyText?: string;
}>(), { minLevel: 2 });
const model = defineModel<string | null>();

const options = computed(() => flatten(buildTree(props.collections))
  .filter(({ node }) => node.level >= props.minLevel)
  .map(({ node }) => ({
    value: node.id,
    label: node.path?.length ? node.path.join(' / ') : node.name,
    disabled: props.exclude?.has(node.id),
  })));
const inner = computed({ get: () => model.value ?? null, set: (v) => { model.value = (v as string | null) ?? null; } });
</script>

<template>
  <Combobox
    :id="id" v-model="inner" :options="options" :placeholder="nullLabel" clearable :disabled="disabled"
    :search-placeholder="searchPlaceholder" :empty-text="emptyText"
  />
</template>
