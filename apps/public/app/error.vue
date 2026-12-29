<script setup lang="ts">
import type { NuxtError } from '#app';

const props = defineProps<{ error: NuxtError }>();
const is404 = computed(() => props.error.statusCode === 404);
useSeoMeta({ title: () => (is404.value ? 'Página não encontrada' : 'Erro'), robots: 'noindex' });
useHead({
  script: [
    {
      key: 'theme-init',
      innerHTML:
        "try{var t=localStorage.getItem('docbase-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}",
    },
  ],
});
const route = useRoute();
const home = computed(() => {
  const m = route.path.match(/^\/s\/([^/]+)/);
  return m ? `/s/${m[1]}` : '/';
});
function back() {
  clearError({ redirect: home.value });
}
</script>

<template>
  <div class="grid min-h-screen place-items-center px-6">
    <div class="max-w-md text-center">
      <p class="text-7xl font-bold tracking-tight text-[var(--accent)]">{{ error.statusCode }}</p>
      <h1 class="mt-4 text-2xl font-semibold tracking-tight">
        {{ is404 ? 'Página não encontrada' : 'Algo deu errado' }}
      </h1>
      <p class="mt-3 text-[var(--muted)]">
        {{
          is404
            ? 'O site ou documento que você procura não existe, foi despublicado ou mudou de endereço.'
            : 'Não foi possível carregar esta página agora. Tente novamente em instantes.'
        }}
      </p>
      <button type="button" class="btn-primary mt-8" @click="back">Voltar ao início</button>
    </div>
  </div>
</template>
