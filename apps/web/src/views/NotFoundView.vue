<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Compass } from 'lucide-vue-next';
import { EmptyState, Button } from '@/components/ui';
const { t } = useI18n();
</script>

<template>
  <div class="flex min-h-[70vh] items-center justify-center">
    <EmptyState :icon="Compass" :title="t('common.notFound')" :description="t('common.notFoundDesc')">
      <Button as-child><RouterLink to="/">{{ t('common.goHome') }}</RouterLink></Button>
    </EmptyState>
  </div>
</template>
