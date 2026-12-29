<script setup lang="ts">
import type { SiteInfo } from '#shared/types/site';
defineProps<{ site: SiteInfo }>();
</script>

<template>
  <footer class="mt-16 border-t border-[var(--border)] pt-6 text-xs text-[var(--muted)]">
    © {{ site.tenantName }} · Publicado com <span class="font-medium text-[var(--fg)]">DocBase</span>
  </footer>
</template>
