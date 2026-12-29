<script setup lang="ts">
import { TooltipProvider } from 'reka-ui';
import { Toaster } from 'vue-sonner';
import { ConfirmDialog } from '@/components/ui';
import { useUiStore } from '@/stores/ui';

const ui = useUiStore();
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <RouterView />
    <ConfirmDialog />
    <Toaster :theme="ui.isDark ? 'dark' : 'light'" position="bottom-right" rich-colors close-button :toast-options="{ class: 'font-sans' }" />
  </TooltipProvider>
</template>
