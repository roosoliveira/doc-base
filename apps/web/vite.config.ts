import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
      '/oauth/register': { target: 'http://localhost:3000' },
      '/oauth/token': { target: 'http://localhost:3000' },
      '/oauth/revoke': { target: 'http://localhost:3000' },
      '/.well-known': { target: 'http://localhost:3000' },
      '/collab': { target: 'ws://localhost:3200', ws: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        /**
         * Dependências pesadas em chunks próprios (cache estável entre deploys e entry pequeno).
         * Editor (Tiptap/ProseMirror) e colaboração (Yjs/Hocuspocus) só são baixados nas telas que os usam.
         */
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          const pkg = id.split('node_modules/').pop()!;
          const has = (...names: string[]) => names.some((n) => pkg.startsWith(n));
          if (has('prosemirror-', 'orderedmap', 'rope-sequence', 'w3c-keyname')) return 'prosemirror';
          if (has('@tiptap/', 'linkifyjs')) return 'tiptap';
          if (has('yjs', 'y-prosemirror', 'y-protocols', 'lib0', '@hocuspocus/')) return 'collab';
          if (has('vue-i18n', '@intlify/')) return 'i18n';
          if (has('@tanstack/')) return 'query';
          // reka-ui fica de fora: o Rollup distribui seus componentes entre os chunks das telas que os usam
          if (has('tailwind-merge', 'class-variance-authority', 'clsx', 'vue-sonner')) return 'ui';
          if (has('better-auth', '@better-auth/', '@better-fetch/', 'nanostores', 'defu', 'jose')) return 'auth';
          if (has('@vue/', 'vue/', 'vue-router', 'pinia', '@vueuse/')) return 'vue';
          return undefined;
        },
      },
    },
  },
});
