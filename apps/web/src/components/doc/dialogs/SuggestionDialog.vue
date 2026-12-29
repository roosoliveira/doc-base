<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MessageSquarePlus } from 'lucide-vue-next';
import { Dialog, Button, FormField } from '@/components/ui';
import MentionTextarea from '@/components/doc/MentionTextarea.vue';
import { useApis } from '@/composables/useTenant';
import { toast } from '@/lib/toast';

/** Sugestão de leitor sobre a Versão Publicada, direcionada ao Dono (D19) */
const props = defineProps<{ documentId: string; language?: string; ownerName?: string | null; quote?: string | null }>();
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ sent: [] }>();
const { t } = useI18n();
const apis = useApis();
const body = ref('');
const sending = ref(false);
watch(open, (o) => { if (o) body.value = ''; });

async function send() {
  if (!body.value.trim()) return;
  sending.value = true;
  try {
    await apis.docs().addComment(props.documentId, {
      kind: 'suggestion', body: body.value.trim(), language: props.language,
      anchor: props.quote ? { quote: props.quote.slice(0, 2000) } : null,
    });
    toast.success(t('doc.suggestion.sent'), props.ownerName ? t('doc.suggestion.sentTo', { name: props.ownerName }) : undefined);
    open.value = false;
    emit('sent');
  } catch (e) { toast.error(e); } finally { sending.value = false; }
}
</script>

<template>
  <Dialog v-model:open="open" :title="t('doc.suggestion.title')" :description="t('doc.suggestion.desc', { name: ownerName ?? t('doc.owner') })">
    <blockquote v-if="quote" class="mb-3 border-l-2 border-amber-500 bg-amber-500/5 px-3 py-2 text-sm italic text-muted-foreground">“{{ quote }}”</blockquote>
    <FormField v-slot="{ id }" :label="t('doc.suggestion.label')" required>
      <MentionTextarea :id="id" v-model="body" :rows="5" :placeholder="t('doc.suggestion.placeholder')" />
    </FormField>
    <template #footer>
      <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button :loading="sending" :disabled="!body.trim()" @click="send"><MessageSquarePlus />{{ t('doc.suggestion.send') }}</Button>
    </template>
  </Dialog>
</template>
