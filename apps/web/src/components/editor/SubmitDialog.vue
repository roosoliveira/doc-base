<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Send, AlertTriangle } from 'lucide-vue-next';
import { Dialog, Button, Textarea, FormField } from '@/components/ui';

/** Envio para revisão: Nota de Alteração obrigatória (D15) */
const props = defineProps<{ loading?: boolean; missingAlt?: number; steps?: number }>();
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ submit: [note: string] }>();
const { t } = useI18n();
const note = ref('');
watch(open, (o) => { if (o) note.value = ''; });
const tooShort = computed(() => note.value.trim().length > 0 && note.value.trim().length < 3);
const blocked = computed(() => (props.missingAlt ?? 0) > 0);
</script>

<template>
  <Dialog v-model:open="open" :title="t('editor.submit.title')" :description="t('editor.submit.desc')">
    <div v-if="blocked" class="mb-4 flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      <AlertTriangle class="mt-0.5 size-4 shrink-0" />{{ t('editor.submit.missingAlt', { n: missingAlt }) }}
    </div>
    <FormField v-slot="{ id }" :label="t('editor.submit.note')" :hint="t('editor.submit.noteHint')" :error="tooShort ? t('editor.submit.noteShort') : null" required>
      <Textarea :id="id" v-model="note" :rows="4" :placeholder="t('editor.submit.notePlaceholder')" autofocus @keydown.meta.enter="note.trim().length >= 3 && !blocked && emit('submit', note.trim())" />
    </FormField>
    <p class="mt-3 text-xs text-muted-foreground">{{ t('editor.submit.policy') }}</p>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button :loading="loading" :disabled="note.trim().length < 3 || blocked" @click="emit('submit', note.trim())"><Send />{{ t('editor.submit.submit') }}</Button>
    </template>
  </Dialog>
</template>
