<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Folder } from 'lucide-vue-next';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui';
import { useTenantNav } from '@/composables/useTenantNav';

type Col = { id?: string; name: string };
const props = defineProps<{ space: { name: string; slug: string }; collection?: (Col & { path?: Col[] }) | null; current?: string; currentTo?: any }>();
const { t } = useI18n();
const nav = useTenantNav();

/** Caminho de Coleções; com mais de 3 níveis, os do meio ficam num menu "…" (D8.1) */
const path = computed<Col[]>(() => (props.collection ? (props.collection.path?.length ? props.collection.path : [props.collection]) : []));
const collapsed = computed(() => path.value.length > 3);
const middle = computed(() => (collapsed.value ? path.value.slice(1, -1) : []));
const shown = computed(() => (collapsed.value ? [path.value[0], path.value[path.value.length - 1]] : path.value));
</script>

<template>
  <nav aria-label="Breadcrumb" class="flex min-w-0 flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
    <RouterLink :to="nav.space(space.slug)" class="truncate hover:text-foreground">{{ space.name }}</RouterLink>
    <template v-for="(c, i) in shown" :key="c.id ?? i">
      <ChevronRight class="size-3.5 shrink-0 opacity-60" />
      <span class="max-w-[12rem] truncate">{{ c.name }}</span>
      <template v-if="collapsed && i === 0">
        <ChevronRight class="size-3.5 shrink-0 opacity-60" />
        <DropdownMenu>
          <DropdownMenuTrigger class="rounded px-1 hover:bg-accent hover:text-foreground" :aria-label="t('nav.morePath')">…</DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="min-w-48">
            <DropdownMenuItem v-for="(m, j) in middle" :key="m.id ?? j" :style="{ paddingLeft: `${8 + j * 12}px` }">
              <Folder />{{ m.name }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>
    </template>
    <template v-if="current">
      <ChevronRight class="size-3.5 shrink-0 opacity-60" />
      <RouterLink v-if="currentTo" :to="currentTo" class="truncate hover:text-foreground">{{ current }}</RouterLink>
      <span v-else class="truncate text-foreground/80" aria-current="page">{{ current }}</span>
    </template>
    <slot />
  </nav>
</template>
