<script setup lang="ts">
// Modo domínio próprio: "/:docSlug" é um documento. No host principal → 404.
const domain = useCustomDomain();
if (!domain.value) notFound();
</script>

<template>
  <DocView v-if="domain" />
</template>
