<script setup lang="ts">
import { computed } from 'vue';
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import { FileText, Lock } from 'lucide-vue-next';
import { ctxOf } from '../context';
import { i18n } from '@/i18n';

const t = i18n.global.t;

const props = defineProps(nodeViewProps);
const ctx = computed(() => ctxOf(props.editor));
const resolved = computed(() => ctx.value.links[props.node.attrs.documentId as string]);
const restricted = computed(() => resolved.value?.restricted === true);
const label = computed(() => resolved.value?.title || (props.node.attrs.label as string) || t('doc.untitledLink'));
const href = computed(() => (resolved.value?.slug ? ctx.value.docHref(resolved.value.slug) : undefined));
</script>

<template>
  <NodeViewWrapper as="span" class="inline">
    <span v-if="restricted" class="doc-link doc-link--restricted" :title="t('doc.restrictedHint')" data-drag-handle><Lock class="size-3" />{{ t('doc.restricted') }}</span>
    <a v-else :href="href" class="doc-link" data-internal-link :data-doc-slug="resolved?.slug" contenteditable="false" data-drag-handle>
      <FileText class="size-3.5" />{{ label }}
    </a>
  </NodeViewWrapper>
</template>
