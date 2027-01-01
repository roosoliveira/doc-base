<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import { PopoverRoot, PopoverTrigger, PopoverAnchor } from 'reka-ui';
import { Sparkles, AlertTriangle, Type, Loader2, Trash2 } from 'lucide-vue-next';
import { PopoverContent, Button, Input } from '@/components/ui';
import { imageSrc } from '@/api/client';
import { ctxOf } from '../context';
import { cn } from '@/lib/utils';
import { i18n } from '@/i18n';

const t = i18n.global.t;

const props = defineProps(nodeViewProps);
const ctx = computed(() => ctxOf(props.editor));
const imageId = computed(() => props.node.attrs.imageId as string | null);
const src = computed(() => (imageId.value ? imageSrc(ctx.value.tenant, imageId.value) : (props.node.attrs.src as string)));
const alt = computed(() => ((props.node.attrs.alt as string | null) ?? '').trim());
const missingAlt = computed(() => !alt.value);
const suggestion = computed(() => (imageId.value ? ctx.value.altSuggestions[imageId.value] : undefined));
const waitingAi = computed(() => !!imageId.value && !!ctx.value.pendingAlt[imageId.value]);
const editable = computed(() => props.editor.isEditable);

const open = ref(false);
const draft = ref(alt.value);
watch(open, (o) => { if (o) draft.value = alt.value || suggestion.value || ''; });
// abre automaticamente quando a sugestão da IA chega para uma imagem recém-enviada
// (não para as que já tinham sugestão: um documento importado abriria dezenas de painéis)
watch([suggestion, waitingAi], ([s], [before, wasWaiting]) => { if (s && !before && wasWaiting && missingAlt.value && editable.value) open.value = true; });

function apply(value: string) {
  const v = value.trim();
  props.updateAttributes({ alt: v });
  if (imageId.value) ctx.value.onAltChange?.(imageId.value, v);
  open.value = false;
}
</script>

<template>
  <NodeViewWrapper :class="cn('image-node', editable && missingAlt && 'image-node--missing-alt')" data-drag-handle>
    <figure class="relative inline-block max-w-full">
      <img :src="src" :alt="alt" :title="(node.attrs.title as string) || undefined" loading="lazy" draggable="false" :class="cn(selected && 'ring-2 ring-ring ring-offset-2 ring-offset-background')" />
      <figcaption v-if="!editable && node.attrs.title">{{ node.attrs.title }}</figcaption>
      <PopoverRoot v-if="editable" v-model:open="open">
        <PopoverAnchor as-child>
          <div class="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
            <PopoverTrigger as-child>
              <button
                type="button" contenteditable="false"
                :class="cn('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium shadow-sm backdrop-blur transition',
                  missingAlt ? 'border-red-500/50 bg-red-600 text-white hover:bg-red-700' : 'bg-background/90 text-foreground hover:bg-background')"
              >
                <AlertTriangle v-if="missingAlt" class="size-3.5" /><Type v-else class="size-3.5" />
                {{ missingAlt ? t('editor.image.altRequired') : t('editor.image.alt') }}
              </button>
            </PopoverTrigger>
            <button
              v-if="missingAlt && suggestion" type="button" contenteditable="false"
              :title="suggestion" :aria-label="`${t('editor.image.use')}: ${suggestion}`"
              class="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-violet-500/40 bg-background/90 px-2 text-xs font-medium text-violet-700 shadow-sm backdrop-blur transition hover:bg-background dark:text-violet-300"
              @click="apply(suggestion)"
            >
              <Sparkles class="size-3.5 shrink-0" /><span class="truncate">{{ t('editor.image.use') }}: {{ suggestion }}</span>
            </button>
            <span v-if="waitingAi && !suggestion" class="inline-flex h-7 items-center gap-1 rounded-md bg-background/90 px-2 text-xs text-muted-foreground shadow-sm"><Loader2 class="size-3 animate-spin" />{{ t('editor.image.aiWorking') }}</span>
          </div>
        </PopoverAnchor>
        <PopoverContent side="bottom" align="start" class="w-80">
          <form class="grid gap-3" @submit.prevent="apply(draft)">
            <div>
              <p class="text-sm font-semibold">{{ t('editor.image.altTitle') }}</p>
              <p class="text-xs text-muted-foreground">{{ t('editor.image.altHelp') }}</p>
            </div>
            <div v-if="suggestion" class="rounded-lg border border-violet-500/30 bg-violet-500/5 p-2.5">
              <p class="flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-300"><Sparkles class="size-3.5" />{{ t('editor.image.aiSuggestion') }}</p>
              <p class="mt-1 text-sm">{{ suggestion }}</p>
              <Button size="xs" variant="soft" class="mt-2" type="button" @click="apply(suggestion)">{{ t('editor.image.use') }}</Button>
            </div>
            <Input v-model="draft" :placeholder="t('editor.image.altPlaceholder')" autofocus />
            <div class="flex justify-between gap-2">
              <Button type="button" size="xs" variant="ghost" class="text-destructive" @click="deleteNode()"><Trash2 />{{ t('editor.image.remove') }}</Button>
              <Button type="submit" size="xs" :disabled="!draft.trim()">{{ t('common.save') }}</Button>
            </div>
          </form>
        </PopoverContent>
      </PopoverRoot>
    </figure>
  </NodeViewWrapper>
</template>
