import type { H3Event } from 'h3';

/** Retorna o domínio próprio (sem porta) se o Host não for o host principal; senão null. */
export function detectCustomDomain(event: H3Event): string | null {
  const cfg = useRuntimeConfig(event);
  const host = (getRequestHeader(event, 'x-forwarded-host') || getRequestHeader(event, 'host') || '').split(',')[0]!.trim().toLowerCase();
  if (!host) return null;
  const mainHosts = String(process.env.PUBLIC_SITE_HOST || cfg.publicSiteHost || 'localhost:3300')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (mainHosts.includes(host)) return null;
  // 127.0.0.1/[::1] na mesma porta do host principal também é "principal"
  const port = host.includes(':') ? host.slice(host.lastIndexOf(':') + 1) : '';
  const hostname = host.replace(/:\d+$/, '');
  if (['127.0.0.1', '[::1]', 'localhost'].includes(hostname) && mainHosts.some((h) => h.endsWith(`:${port}`))) return null;
  return hostname;
}
