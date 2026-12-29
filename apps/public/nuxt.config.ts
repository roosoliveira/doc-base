import tailwindcss from '@tailwindcss/vite';

export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  ssr: true,
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss() as any] },
  runtimeConfig: {
    // NUXT_API_URL / API_URL
    apiUrl: process.env.API_URL ?? 'http://localhost:3000',
    // host(s) do site principal; qualquer outro Host = domínio próprio
    publicSiteHost: process.env.PUBLIC_SITE_HOST ?? 'localhost:3300',
  },
  app: {
    head: {
      htmlAttrs: { lang: 'pt-BR' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&display=swap',
        },
      ],
    },
  },
  nitro: {
    // @docbase/shared é TS puro do monorepo: precisa ser empacotado
    externals: { inline: ['@docbase/shared'] },
    typescript: { tsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } } },
  },
  build: { transpile: ['@docbase/shared'] },
  // alinhado ao tsconfig.base do monorepo (@docbase/shared é checado junto)
  typescript: {
    strict: true,
    tsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
    sharedTsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
    nodeTsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
  },
});
