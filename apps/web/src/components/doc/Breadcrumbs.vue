<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next';
import { useTenantNav } from '@/composables/useTenantNav';

defineProps<{ space: { name: string; slug: string }; collection?: { name: string } | null; current?: string; currentTo?: any }>();
const nav = useTenantNav();
</script>

<template>
  <nav aria-label="Breadcrumb" class="flex min-w-0 flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
    <RouterLink :to="nav.space(space.slug)" class="truncate hover:text-foreground">{{ space.name }}</RouterLink>
    <template v-if="collection">
      <ChevronRight class="size-3.5 shrink-0 opacity-60" />
      <span class="truncate">{{ collection.name }}</span>
    </template>
    <template v-if="current">
      <ChevronRight class="size-3.5 shrink-0 opacity-60" />
      <RouterLink v-if="currentTo" :to="currentTo" class="truncate hover:text-foreground">{{ current }}</RouterLink>
      <span v-else class="truncate text-foreground/80" aria-current="page">{{ current }}</span>
    </template>
    <slot />
  </nav>
</template>
