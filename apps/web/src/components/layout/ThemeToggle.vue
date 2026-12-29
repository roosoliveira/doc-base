<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Moon, Sun } from 'lucide-vue-next';
import { Button, Tooltip } from '@/components/ui';
import { useUiStore } from '@/stores/ui';

const ui = useUiStore();
const { t } = useI18n();
</script>

<template>
  <Tooltip :content="ui.isDark ? t('nav.lightMode') : t('nav.darkMode')" side="bottom">
    <Button variant="ghost" size="icon-sm" :aria-label="t('nav.toggleTheme')" @click="ui.toggleTheme()">
      <Sun v-if="ui.isDark" />
      <Moon v-else />
    </Button>
  </Tooltip>
</template>
