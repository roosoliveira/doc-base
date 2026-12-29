import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { tenantApi, documentsApi, adminApi } from '@/api';
import { useSessionStore } from '@/stores/session';

/** Slug da Empresa atual (parâmetro :tenant da rota) */
export function useTenantSlug() {
  const route = useRoute();
  return computed(() => String(route.params.tenant ?? ''));
}

/** APIs ligadas à Empresa atual. Use dentro de funções (`apis().tenant.spaces()`) para sempre pegar o slug atual. */
export function useApis() {
  const slug = useTenantSlug();
  return {
    slug,
    tenant: () => tenantApi(slug.value),
    docs: () => documentsApi(slug.value),
    admin: () => adminApi(slug.value),
  };
}

/** Chaves de query padronizadas (invalidar com queryClient.invalidateQueries({ queryKey: qk.x(slug) })) */
export const qk = {
  spaces: (s: string) => ['t', s, 'spaces'] as const,
  tree: (s: string, spaceId: string) => ['t', s, 'tree', spaceId] as const,
  trees: (s: string) => ['t', s, 'tree'] as const,
  types: (s: string) => ['t', s, 'document-types'] as const,
  members: (s: string) => ['t', s, 'members'] as const,
  groups: (s: string) => ['t', s, 'groups'] as const,
  serviceAccounts: (s: string) => ['t', s, 'service-accounts'] as const,
  pending: (s: string) => ['t', s, 'pending'] as const,
  templates: (s: string, spaceId?: string) => ['t', s, 'templates', spaceId ?? null] as const,
  doc: (s: string, slugOrId: string, lang?: string) => ['t', s, 'doc', slugOrId, lang ?? null] as const,
  docs: (s: string) => ['t', s, 'doc'] as const,
  docList: (s: string, q: unknown) => ['t', s, 'documents', q] as const,
  review: (s: string, id: string, lang?: string) => ['t', s, 'review', id, lang ?? null] as const,
  versions: (s: string, id: string, lang?: string) => ['t', s, 'versions', id, lang ?? null] as const,
  comments: (s: string, id: string, lang?: string) => ['t', s, 'comments', id, lang ?? null] as const,
  backlinks: (s: string, id: string) => ['t', s, 'backlinks', id] as const,
  access: (s: string, type: string, id: string) => ['t', s, 'access', type, id] as const,
  trash: (s: string) => ['t', s, 'trash'] as const,
  // administração
  invitations: (s: string) => ['t', s, 'invitations'] as const,
  group: (s: string, id: string) => ['t', s, 'group', id] as const,
  adminTypes: (s: string) => ['t', s, 'admin-types'] as const,
  collections: (s: string, spaceId: string) => ['t', s, 'collections', spaceId] as const,
  policy: (s: string, type: string, id: string) => ['t', s, 'policy', type, id] as const,
  adminTemplates: (s: string) => ['t', s, 'admin-templates'] as const,
  serviceAccountsFull: (s: string) => ['t', s, 'service-accounts-full'] as const,
  audit: (s: string, q: unknown) => ['t', s, 'audit', q] as const,
  analytics: (s: string, days: number) => ['t', s, 'analytics', days] as const,
  jobs: (s: string) => ['t', s, 'jobs'] as const,
  accessRequests: (s: string, all: boolean) => ['t', s, 'access-requests', all] as const,
  emergency: (s: string) => ['t', s, 'emergency'] as const,
};

export function useSpaces() {
  const slug = useTenantSlug();
  return useQuery({ queryKey: computed(() => qk.spaces(slug.value)), queryFn: () => tenantApi(slug.value).spaces(), enabled: computed(() => !!slug.value) });
}

export function useDocumentTypes() {
  const slug = useTenantSlug();
  return useQuery({ queryKey: computed(() => qk.types(slug.value)), queryFn: () => tenantApi(slug.value).documentTypes(), enabled: computed(() => !!slug.value), staleTime: 300_000 });
}

export function useMembers() {
  const slug = useTenantSlug();
  return useQuery({ queryKey: computed(() => qk.members(slug.value)), queryFn: () => tenantApi(slug.value).members(), enabled: computed(() => !!slug.value), staleTime: 120_000 });
}

export function useGroups(enabled = computed(() => true)) {
  const slug = useTenantSlug();
  return useQuery({ queryKey: computed(() => qk.groups(slug.value)), queryFn: () => tenantApi(slug.value).groups(), enabled: computed(() => !!slug.value && enabled.value), staleTime: 120_000 });
}

export function usePending() {
  const slug = useTenantSlug();
  const session = useSessionStore();
  return useQuery({
    queryKey: computed(() => qk.pending(slug.value)),
    queryFn: () => tenantApi(slug.value).pending(),
    enabled: computed(() => !!slug.value && !!session.tenant),
    refetchInterval: 120_000,
  });
}
