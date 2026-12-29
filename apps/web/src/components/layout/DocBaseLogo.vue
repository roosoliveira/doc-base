<script setup lang="ts">
defineProps<{ withText?: boolean }>();
</script>

<template>
  <span class="inline-flex items-center gap-2 font-semibold tracking-tight">
    <svg viewBox="0 0 32 32" class="size-7" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path d="M10 8h7a7 7 0 0 1 0 14h-7z" fill="none" stroke="#fff" stroke-width="3" />
      <path d="M10 24.5h12" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round" />
    </svg>
    <span v-if="withText" class="text-[15px]">DocBase</span>
  </span>
</template>
