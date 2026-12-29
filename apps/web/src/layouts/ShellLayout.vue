<script setup lang="ts">
import DocBaseLogo from '@/components/layout/DocBaseLogo.vue';
import ThemeToggle from '@/components/layout/ThemeToggle.vue';
import UserMenu from '@/components/layout/UserMenu.vue';
</script>

<template>
  <div class="min-h-dvh bg-background">
    <header class="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-md">
      <RouterLink to="/" class="rounded-md focus-visible:ring-2 focus-visible:ring-ring"><DocBaseLogo with-text /></RouterLink>
      <div class="flex items-center gap-1"><ThemeToggle /><UserMenu /></div>
    </header>
    <main class="mx-auto w-full max-w-5xl px-4 py-10 md:px-6"><RouterView /></main>
  </div>
</template>
