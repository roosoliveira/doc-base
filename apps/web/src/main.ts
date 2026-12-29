import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { VueQueryPlugin } from '@tanstack/vue-query';
import App from './App.vue';
import { router } from './router';
import { i18n, i18nReady } from './i18n';
import { queryClient } from './lib/query';
import { onUnauthorized } from './api/client';
import { useSessionStore } from './stores/session';
import './styles/main.css';
import 'vue-sonner/style.css';

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(router);
app.use(VueQueryPlugin, { queryClient });

// sessão expirada em qualquer chamada → volta ao login preservando o destino
onUnauthorized(() => {
  const s = useSessionStore();
  s.me = null;
  const cur = router.currentRoute.value;
  if (!cur.matched.some((r) => r.meta.public)) router.replace({ name: 'login', query: { redirect: cur.fullPath } });
});

// idioma salvo diferente de pt-BR: espera o chunk de mensagens para não piscar textos em português
i18nReady.finally(() => app.mount('#app'));
