<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { TYPE_ICONS } from '@/components/doc/typeIcons';
import { Input } from '@/components/ui';
import { cn } from '@/lib/utils';

/** Ícone de Espaço/Tipo: um ícone lucide conhecido ou um emoji */
defineProps<{ allowEmoji?: boolean }>();
const model = defineModel<string | null>();
const { t } = useI18n();
const isEmoji = (v?: string | null) => !!v && /\p{Extended_Pictographic}/u.test(v);
</script>

<template>
  <div class="grid gap-2">
    <div class="flex flex-wrap gap-1">
      <button
        type="button" :class="cn('flex h-8 items-center justify-center rounded-md border px-2 text-xs text-muted-foreground transition hover:bg-accent', !model && 'border-primary bg-primary-soft text-primary')"
        @click="model = null"
      >{{ t('admin.common.noIcon') }}</button>
      <button
        v-for="(ic, k) in TYPE_ICONS" :key="k" type="button" :title="k" :aria-label="k" :aria-pressed="model === k"
        :class="cn('flex size-8 items-center justify-center rounded-md border transition hover:bg-accent', model === k ? 'border-primary bg-primary-soft text-primary' : 'text-muted-foreground')"
        @click="model = k"
      ><component :is="ic" class="size-4" /></button>
    </div>
    <label v-if="allowEmoji" class="flex items-center gap-2 text-xs text-muted-foreground">
      {{ t('admin.common.orEmoji') }}
      <Input :model-value="isEmoji(model) ? model : ''" class="h-8 w-20 text-center text-base" maxlength="4" placeholder="📘" @update:model-value="model = ($event as string) || null" />
    </label>
  </div>
</template>
