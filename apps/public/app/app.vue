<template>
  <NuxtRouteAnnouncer />
  <NuxtPage />
</template>

<script setup lang="ts">
useHead({
  script: [
    {
      key: 'theme-init',
      tagPosition: 'head',
      // aplica o modo escuro antes da primeira pintura (evita flash)
      innerHTML:
        "try{var t=localStorage.getItem('docbase-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}",
    },
  ],
});
</script>
