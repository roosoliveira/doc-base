/** Modo domínio próprio: Host ≠ PUBLIC_SITE_HOST → as páginas em / e /:docSlug usam /api/public/domains/:host */
export default defineEventHandler((event) => {
  event.context.customDomain = detectCustomDomain(event);
});

declare module 'h3' {
  interface H3EventContext {
    customDomain?: string | null;
  }
}
