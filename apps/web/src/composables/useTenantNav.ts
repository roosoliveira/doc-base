import { useTenantSlug } from './useTenant';

/** Construtores de rotas dentro da Empresa */
export function useTenantNav() {
  const slug = useTenantSlug();
  const lq = (lang?: string | null) => (lang ? { lang } : {});
  return {
    home: () => ({ name: 'home', params: { tenant: slug.value } }),
    space: (spaceSlug: string) => ({ name: 'space', params: { tenant: slug.value, spaceSlug } }),
    doc: (docSlug: string, lang?: string | null) => ({ name: 'doc', params: { tenant: slug.value, docSlug }, query: lq(lang) }),
    edit: (docSlug: string, lang?: string | null) => ({ name: 'doc-edit', params: { tenant: slug.value, docSlug }, query: lq(lang) }),
    review: (docSlug: string, lang?: string | null) => ({ name: 'doc-review', params: { tenant: slug.value, docSlug }, query: lq(lang) }),
    history: (docSlug: string, lang?: string | null) => ({ name: 'doc-history', params: { tenant: slug.value, docSlug }, query: lq(lang) }),
    search: (q?: string) => ({ name: 'search', params: { tenant: slug.value }, query: q ? { q } : {} }),
    trash: () => ({ name: 'trash', params: { tenant: slug.value } }),
    requestAccess: () => ({ name: 'request-access', params: { tenant: slug.value } }),
    admin: (section = 'empresa') => ({ name: `admin-${section}`, params: { tenant: slug.value } }),
  };
}
