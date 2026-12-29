<script setup lang="ts">
import type { Component } from 'vue';
/** Cabeçalho padrão de página (título, descrição, ícone e ações) */
defineProps<{ title: string; description?: string; icon?: Component }>();
</script>

<template>
  <header class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div class="flex min-w-0 items-start gap-3">
      <div v-if="icon" class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card shadow-xs"><component :is="icon" class="size-4.5 text-primary" /></div>
      <div class="min-w-0">
        <h1 class="text-xl font-semibold tracking-tight">{{ title }}</h1>
        <p v-if="description" class="mt-1 max-w-2xl text-sm text-muted-foreground">{{ description }}</p>
        <slot name="meta" />
      </div>
    </div>
    <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2"><slot name="actions" /></div>
  </header>
</template>
