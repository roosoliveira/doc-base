<script setup lang="ts">
import { computed } from 'vue';
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3';
import { CALLOUT_VARIANTS } from '@docbase/shared/editor';
import { cn } from '@/lib/utils';
import { i18n } from '@/i18n';

const props = defineProps(nodeViewProps);
const variant = computed(() => (props.node.attrs.variant as string) ?? 'info');
const LABELS = computed<Record<string, string>>(() => Object.fromEntries(CALLOUT_VARIANTS.map((v) => [v, i18n.global.t(`editor.callout.${v}`)])));
const DOT: Record<string, string> = { info: 'bg-blue-600', warning: 'bg-amber-600', danger: 'bg-red-600', success: 'bg-green-600', tip: 'bg-violet-600' };
</script>

<template>
  <NodeViewWrapper class="callout group/callout" data-callout :data-variant="variant">
    <div v-if="editor.isEditable" contenteditable="false" class="absolute right-2 top-2 hidden gap-1 rounded-md border bg-popover p-1 shadow-sm group-hover/callout:flex">
      <button
        v-for="v in CALLOUT_VARIANTS" :key="v" type="button" :title="LABELS[v]" :aria-label="LABELS[v]"
        :class="cn('size-4 rounded-full ring-offset-1 ring-offset-popover transition', DOT[v], v === variant && 'ring-2 ring-foreground/50')"
        @click="updateAttributes({ variant: v })"
      />
    </div>
    <NodeViewContent />
  </NodeViewWrapper>
</template>
