import type { SiteInfo } from '#shared/types/site';

/** Domínio próprio detectado no servidor (middleware) e hidratado no cliente. */
export function useCustomDomain() {
  return useState<string | null>('customDomain', () => (import.meta.server ? (useRequestEvent()?.context.customDomain ?? null) : null));
}

/** Query de referência ao site para as rotas Nitro (?site= ou ?domain=), ou null se não houver site. */
export function useSiteQuery() {
  const route = useRoute();
  const domain = useCustomDomain();
  return computed<Record<string, string> | null>(() => {
    const slug = route.params.siteSlug;
    if (typeof slug === 'string' && slug) return { site: slug } as Record<string, string>;
    if (domain.value) return { domain: domain.value } as Record<string, string>;
    return null;
  });
}

export function notFound(message = 'Página não encontrada'): never {
  throw createError({ statusCode: 404, statusMessage: message, fatal: true });
}

/** Converte erros do useFetch em página de erro (404 ou genérica). */
export function raiseFetchError(err: unknown): never {
  const status = (err as any)?.statusCode ?? (err as any)?.status ?? 500;
  if (status === 404) notFound();
  throw createError({ statusCode: status, statusMessage: 'Não foi possível carregar o site', fatal: true });
}

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgb\(|hsl\(|oklch\()/i;
const FONTS: Record<string, string> = {
  inter: "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "'Source Serif 4', ui-serif, Georgia, Cambria, 'Times New Roman', serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
};

/** Aplica o tema da empresa (cor de destaque + fonte) como variáveis CSS no <html>. */
export function useSiteTheme(site: Ref<SiteInfo | undefined | null>) {
  useHead(() => {
    const t = site.value?.theme;
    const accent = t?.accentColor && COLOR_RE.test(t.accentColor) ? t.accentColor : '#4f46e5';
    const font = FONTS[String(t?.font ?? 'inter')] ?? FONTS.inter;
    return {
      htmlAttrs: { style: `--accent:${accent};--font-body:${font}`, 'data-font': String(t?.font ?? 'inter') },
    };
  });
}

export function logoUrl(imgSite: string, site?: SiteInfo | null) {
  return site?.theme.logoImageId ? `/_img/${encodeURIComponent(imgSite)}/${encodeURIComponent(site.theme.logoImageId)}` : null;
}

const LANGS: Record<string, string> = {
  'pt-br': 'Português', pt: 'Português', 'pt-pt': 'Português (PT)', en: 'English', 'en-us': 'English', 'en-gb': 'English (UK)',
  es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', ja: '日本語', zh: '中文',
};
export function languageName(code: string) {
  return LANGS[code.toLowerCase()] ?? code.toUpperCase();
}

export function formatDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Sao_Paulo' }).format(d);
}

/** Canonical absoluto a partir da URL da requisição (sem query, exceto lang). */
export function useCanonical(extra?: () => string | undefined) {
  const url = useRequestURL();
  const route = useRoute();
  return computed(() => {
    const lang = extra?.();
    return `${url.origin}${route.path}${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
  });
}
