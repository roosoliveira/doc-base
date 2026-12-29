<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Avatar, Tooltip } from '@/components/ui';

defineProps<{ users: { clientId: number; name: string; color: string }[] }>();
const { t } = useI18n();
</script>

<template>
  <div v-if="users.length" class="flex items-center gap-2" :aria-label="t('editor.presence', { n: users.length })">
    <div class="flex -space-x-2">
      <Tooltip v-for="u in users.slice(0, 5)" :key="u.clientId" :content="u.name" side="bottom">
        <span class="relative">
          <Avatar :name="u.name" :color="u.color" size="sm" ring />
          <span class="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
        </span>
      </Tooltip>
      <span v-if="users.length > 5" class="flex size-7 items-center justify-center rounded-full bg-muted text-[11px] font-medium ring-2 ring-background">+{{ users.length - 5 }}</span>
    </div>
  </div>
</template>
