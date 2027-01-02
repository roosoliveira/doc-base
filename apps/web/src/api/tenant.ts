import { api, t } from './client';
import type {
  Tenant, Space, SpaceTree, Collection, DocumentType, Pending, Member, Group, ServiceAccountLite, AccessRules, AccessRule, MyAccess,
  RequestableSpace, Template, SearchInput, SearchHit, Job, ImageInfo, TrashItem,
} from './types';

/** Empresa, Espaços, Tipos, Pendências, Busca, Acesso, Templates, Jobs — tudo sob /api/t/:tenant */
export const tenantApi = (tenant: string) => ({
  get: () => api.get<Tenant>(t(tenant, '/')),
  update: (body: { name?: string; defaultLanguage?: string; theme?: Record<string, string | null> }) => api.patch<Tenant>(t(tenant, '/'), body),

  // membros e grupos
  members: () => api.get<Member[]>(t(tenant, '/members')),
  groups: () => api.get<Group[]>(t(tenant, '/groups')),
  serviceAccounts: () => api.get<ServiceAccountLite[]>(t(tenant, '/service-accounts')),

  // espaços
  spaces: () => api.get<Space[]>(t(tenant, '/spaces')),
  space: (id: string) => api.get<Space>(t(tenant, `/spaces/${id}`)),
  tree: (spaceId: string, lang?: string) => api.get<SpaceTree>(t(tenant, `/spaces/${spaceId}/tree`), { lang }),
  collections: (spaceId: string) => api.get<Collection[]>(t(tenant, `/spaces/${spaceId}/collections`)),
  createCollection: (spaceId: string, body: { name: string; description?: string | null; parentId?: string | null }) => api.post<Collection>(t(tenant, `/spaces/${spaceId}/collections`), body),
  requestableSpaces: () => api.get<RequestableSpace[]>(t(tenant, '/requestable-spaces')),
  requestAccess: (spaceId: string, message?: string) => api.post<{ id: string }>(t(tenant, `/spaces/${spaceId}/access-requests`), { message }),
  accessRequests: () => api.get<any[]>(t(tenant, '/access-requests')),
  decideAccessRequest: (id: string, approve: boolean, role?: string) => api.post<void>(t(tenant, `/access-requests/${id}/decide`), { approve, role }),

  // acesso
  accessRules: (type: 'space' | 'collection' | 'document', id: string) => api.get<AccessRules>(t(tenant, `/access/${type}/${id}`)),
  setAccessRules: (type: 'space' | 'collection' | 'document', id: string, rules: AccessRule[]) =>
    api.put<AccessRules>(t(tenant, `/access/${type}/${id}`), { rules: rules.map(({ principalType, principalId, role }) => ({ principalType, principalId, role })) }),
  myAccess: (type: 'space' | 'collection' | 'document', id: string) => api.get<MyAccess>(t(tenant, `/access/${type}/${id}/me`)),

  // tipos e templates
  documentTypes: () => api.get<DocumentType[]>(t(tenant, '/document-types')),
  templates: (spaceId?: string) => api.get<Template[]>(t(tenant, '/templates'), { spaceId }),

  // pendências
  pending: () => api.get<Pending>(t(tenant, '/pending')),
  markMentionsSeen: (commentIds: string[]) => api.post<void>(t(tenant, '/mentions/seen'), { commentIds }),

  // busca
  search: (body: SearchInput) => api.post<{ hits: SearchHit[]; total?: number }>(t(tenant, '/search'), body),

  // imagens
  createImageUpload: (body: { documentId?: string | null; filename: string; contentType: string; size: number }) =>
    api.post<{ id: string; uploadUrl: string; headers?: Record<string, string>; method?: string }>(t(tenant, '/images/uploads'), body),
  confirmImage: (id: string) => api.post<ImageInfo>(t(tenant, `/images/${id}/confirm`)),
  documentImages: (documentId: string) => api.get<ImageInfo[]>(t(tenant, `/documents/${documentId}/images`)),
  image: (id: string) => api.get<ImageInfo>(t(tenant, `/images/${id}`)),
  setImageAlt: (id: string, altText: string) => api.patch<ImageInfo>(t(tenant, `/images/${id}`), { altText }),

  // jobs
  job: (id: string) => api.get<Job>(t(tenant, `/jobs/${id}`)),
  jobs: () => api.get<Job[]>(t(tenant, '/jobs')),

  // lixeira
  trash: () => api.get<TrashItem[]>(t(tenant, '/trash')),
});
export type TenantApi = ReturnType<typeof tenantApi>;
