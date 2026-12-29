<script setup lang="ts">
// Modo domínio próprio: "/" é a home do site. No host principal não há site em "/".
const domain = useCustomDomain();
</script>

<template>
  <SiteHomeView v-if="domain" />
  <RootLanding v-else />
</template>
