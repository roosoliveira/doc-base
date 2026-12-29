import type { H3Event } from 'h3';

/** Referência a um site: por slug (/s/:slug) ou por domínio próprio. */
export type SiteRef = { site: string } | { domain: string };

export function apiBase(event: H3Event): string {
  const cfg = useRuntimeConfig(event);
  // API_URL em tempo de execução tem precedência (NUXT_API_URL também funciona via runtimeConfig)
  return String(process.env.API_URL || cfg.apiUrl || 'http://localhost:3000').replace(/\/$/, '');
}

/** Lê ?site= ou ?domain= (ou o domínio detectado pelo middleware). */
export function siteRefFromQuery(event: H3Event): SiteRef {
  const q = getQuery(event);
  if (typeof q.site === 'string' && q.site) return { site: q.site };
  const domain = (typeof q.domain === 'string' && q.domain) || event.context.customDomain;
  if (domain) return { domain: String(domain) };
  throw createError({ statusCode: 404, statusMessage: 'Site não encontrado', data: { error: { code: 'not_found' } } });
}

export function sitePath(ref: SiteRef): string {
  return 'site' in ref
    ? `/api/public/sites/${encodeURIComponent(ref.site)}`
    : `/api/public/domains/${encodeURIComponent(ref.domain)}`;
}

/** GET no API público, repassando 404 e outros erros com o mesmo status. */
export async function apiGet<T>(event: H3Event, path: string, query?: Record<string, string | undefined>): Promise<T> {
  try {
    return await $fetch<T>(apiBase(event) + path, { query, headers: { accept: 'application/json' }, retry: 0, timeout: 15000 });
  } catch (err: any) {
    const status = err?.response?.status ?? err?.statusCode;
    if (status === 404) {
      throw createError({ statusCode: 404, statusMessage: 'Não encontrado', data: { error: { code: 'not_found' } } });
    }
    throw createError({
      statusCode: typeof status === 'number' && status >= 400 ? status : 502,
      statusMessage: 'Falha ao consultar a API',
      data: err?.data ?? { error: { code: 'upstream_error' } },
    });
  }
}
