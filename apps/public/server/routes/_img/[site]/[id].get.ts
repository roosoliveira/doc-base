/** Imagens: /_img/:site/:id ('_' = domínio próprio pelo Host) → redireciona para a URL assinada do API */
export default defineEventHandler(async (event) => {
  const site = getRouterParam(event, 'site') ?? '_';
  const id = getRouterParam(event, 'id') ?? '';
  const domain = event.context.customDomain;
  const ref: SiteRef | null = site !== '_' ? { site } : domain ? { domain } : null;
  if (!ref || !/^[\w-]+$/.test(id)) throw createError({ statusCode: 404, statusMessage: 'Imagem não encontrada' });

  const url = `${apiBase(event)}${sitePath(ref)}/images/${encodeURIComponent(id)}`;
  const res = await fetch(url, { redirect: 'manual' }).catch(() => null);
  if (!res) throw createError({ statusCode: 502, statusMessage: 'API indisponível' });
  const location = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && location) {
    setResponseHeader(event, 'cache-control', 'public, max-age=300');
    return sendRedirect(event, new URL(location, url).toString(), 302);
  }
  if (res.ok) {
    // API devolveu o binário diretamente: repassa
    setResponseHeader(event, 'content-type', res.headers.get('content-type') ?? 'application/octet-stream');
    setResponseHeader(event, 'cache-control', 'public, max-age=300');
    return new Uint8Array(await res.arrayBuffer());
  }
  throw createError({ statusCode: res.status === 404 ? 404 : 502, statusMessage: 'Imagem não encontrada' });
});
