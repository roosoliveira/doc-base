<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AlertTriangle } from 'lucide-vue-next';
import Dialog from './Dialog.vue';
import Button from './Button.vue';
import Input from './Input.vue';
import { confirmState } from './confirm';

const { t } = useI18n();
const typed = ref('');
watch(() => confirmState.open, (o) => {
  if (!o) { confirmState.resolve?.(false); confirmState.resolve = null; }
  typed.value = '';
});
function answer(v: boolean) {
  confirmState.resolve?.(v);
  confirmState.resolve = null;
  confirmState.open = false;
}
</script>

<template>
  <Dialog v-model:open="confirmState.open" size="sm" hide-close>
    <template #header>
      <div class="flex gap-3">
        <div v-if="confirmState.options?.destructive" class="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle class="size-4" /></div>
        <div>
          <h2 class="text-base font-semibold">{{ confirmState.options?.title }}</h2>
          <p v-if="confirmState.options?.description" class="mt-1 text-sm text-muted-foreground whitespace-pre-line">{{ confirmState.options.description }}</p>
        </div>
      </div>
    </template>
    <div v-if="confirmState.options?.typeToConfirm" class="grid gap-2">
      <p class="text-sm">{{ t('common.typeToConfirm', { text: confirmState.options.typeToConfirm }) }}</p>
      <Input v-model="typed" autofocus />
    </div>
    <template #footer>
      <Button variant="ghost" @click="answer(false)">{{ confirmState.options?.cancelText ?? t('common.cancel') }}</Button>
      <Button
        :variant="confirmState.options?.destructive ? 'destructive' : 'default'"
        :disabled="!!confirmState.options?.typeToConfirm && typed !== confirmState.options.typeToConfirm"
        @click="answer(true)"
      >{{ confirmState.options?.confirmText ?? t('common.confirm') }}</Button>
    </template>
  </Dialog>
</template>
