/** Administração da Empresa (Owner/Admin) e Plataforma (Super-admin). Formatos espelham packages/core/src. */
import { api, t } from './client';
import type {
  TenantRole, Space, Collection, DocumentType, ApprovalStep, Template, DocMetadata, FieldType, SpaceRole, Job,
} from './types';
import type { PMNode } from '@docbase/shared';

export interface PendingInvitation { id: string; email: string; role: TenantRole; expiresAt: string; createdAt: string }
export interface InviteResult { id: string; email: string; role: TenantRole; devToken?: string }
export interface GroupDetail { id: string; name: string; description: string | null; externalId?: string | null; members: { userId: string; name: string; email: string }[] }
export interface ApprovalPolicy { resourceType: 'space' | 'collection'; resourceId: string; steps: ApprovalStep[] | null; inherited: boolean }
export interface PublicSiteTheme { accentColor?: string; font?: 'inter' | 'serif' | 'mono'; logoImageId?: string; title?: string }
export interface PublicSiteInput { enabled: boolean; slug?: string; domain?: string | null; theme?: PublicSiteTheme }

export interface ApiKeyInfo {
  id: string; serviceAccountId: string; name: string; prefix: string; capability: 'read' | 'read_propose'; spaceIds: string[];
  expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; createdAt: string;
}
export interface ServiceAccount { id: string; name: string; description: string | null; disabledAt: string | null; createdAt: string; createdBy: string | null; keys: ApiKeyInfo[] }
export interface CreatedApiKey { id: string; key: string; prefix: string; capability: 'read' | 'read_propose'; spaceIds: string[] }

export interface AuditEvent {
  id: number; tenantId: string | null; tenantName?: string | null; tenantSlug?: string | null; actorType: string; actorId: string | null; actorName?: string | null; action: string;
  resourceType: string | null; resourceId: string | null; data: Record<string, unknown> | null; ip: string | null; createdAt: string;
}
/** tenantId: vazio = todas as Empresas, 'platform' = só eventos sem Empresa, ou o uuid de uma Empresa */
export interface PlatformAuditQuery { tenantId?: string; action?: string; before?: number; limit?: number }
export interface AuditPage { items: AuditEvent[]; nextBefore: number | null }
export interface AuditQuery { action?: string; actorId?: string; resourceId?: string; from?: string; to?: string; before?: number; limit?: number }

export interface Analytics {
  days: number;
  totals: { documents: number; published: number; inReview: number; overdue: number; searches: number; mcpSearches: number };
  topDocs: { id: string; slug: string; title: string; aiViews: number; humanViews: number; total: number }[];
  zeroResults: { query: string; count: number; lastAt: string; sources: string[] }[];
  neverViewed: { id: string; slug: string; title: string; publishedAt: string | null; spaceName: string }[];
  approval: { avgHours: number; published: number };
  searches: { day: string; total: number; zeroResults: number; mcp: number }[];
  overdueReviews: { id: string; slug: string; title: string; reviewDueAt: string; spaceName: string; ownerName: string | null; daysOverdue: number }[];
}

export interface EmergencyAccessEntry { id: string; superAdminId: string; reason: string; expiresAt: string; revokedAt: string | null; createdAt: string }
export interface AccessRequestRow { id: string; spaceId: string; spaceName: string; userId: string; userName: string; userEmail: string; message: string | null; status: 'pending' | 'approved' | 'denied'; createdAt: string }
export interface JobRow extends Job { kind?: string; completedAt?: string | null }

export interface TemplateInput {
  name: string; description?: string | null; documentTypeKey: string; contentJson: PMNode; metadataDefaults: DocMetadata; requiredFields: string[]; spaceId?: string | null;
}
export interface CustomFieldInput { key: string; label: string; fieldType: FieldType; options: string[]; required: boolean; position: number }

export const adminApi = (tenant: string) => ({
  // empresa
  requestDeletion: () => api.post<{ purgeAt: string }>(t(tenant, '/deletion')),

  // membros
  invitations: () => api.get<PendingInvitation[]>(t(tenant, '/invitations')),
  invite: (email: string, role: TenantRole) => api.post<InviteResult>(t(tenant, '/invitations'), { email, role }),
  revokeInvitation: (id: string) => api.del<void>(t(tenant, `/invitations/${id}`)),
  updateMember: (userId: string, role: TenantRole) => api.patch<void>(t(tenant, `/members/${userId}`), { role }),
  removeMember: (userId: string) => api.del<void>(t(tenant, `/members/${userId}`)),

  // grupos
  group: (id: string) => api.get<GroupDetail>(t(tenant, `/groups/${id}`)),
  createGroup: (body: { name: string; description?: string | null }) => api.post<GroupDetail>(t(tenant, '/groups'), body),
  updateGroup: (id: string, body: { name: string; description?: string | null }) => api.put<GroupDetail>(t(tenant, `/groups/${id}`), body),
  deleteGroup: (id: string) => api.del<void>(t(tenant, `/groups/${id}`)),
  setGroupMembers: (id: string, userIds: string[]) => api.put<GroupDetail>(t(tenant, `/groups/${id}/members`), { userIds }),

  // espaços e coleções
  createSpace: (body: { name: string; slug?: string; description?: string | null; icon?: string | null }) => api.post<Space>(t(tenant, '/spaces'), body),
  updateSpace: (id: string, body: { name?: string; slug?: string; description?: string | null; icon?: string | null; position?: number }) => api.patch<Space>(t(tenant, `/spaces/${id}`), body),
  archiveSpace: (id: string, archived: boolean) => api.post<void>(t(tenant, `/spaces/${id}/archive`), { archived }),
  deleteSpace: (id: string) => api.del<void>(t(tenant, `/spaces/${id}`)),
  updateCollection: (id: string, body: { name?: string; description?: string | null; position?: number; parentId?: string | null }) => api.patch<Collection>(t(tenant, `/collections/${id}`), body),
  deleteCollection: (id: string) => api.del<{ movedCollections: number; movedDocuments: number }>(t(tenant, `/collections/${id}`)),
  setPublicSite: (spaceId: string, body: PublicSiteInput) => api.put<Space>(t(tenant, `/spaces/${spaceId}/public-site`), body),
  policy: (type: 'space' | 'collection', id: string) => api.get<ApprovalPolicy>(t(tenant, `/approval-policies/${type}/${id}`)),
  setPolicy: (type: 'space' | 'collection', id: string, steps: ApprovalStep[] | null) => api.put<ApprovalPolicy>(t(tenant, `/approval-policies/${type}/${id}`), { steps }),

  // tipos e campos
  documentTypes: (archived = false) => api.get<DocumentType[]>(t(tenant, '/document-types'), { archived: archived ? '1' : undefined }),
  createType: (body: { key: string; name: string; description?: string | null; icon?: string | null }) => api.post<DocumentType>(t(tenant, '/document-types'), body),
  updateType: (id: string, body: { name?: string; description?: string | null; icon?: string | null; archived?: boolean }) => api.patch<DocumentType>(t(tenant, `/document-types/${id}`), body),
  upsertField: (typeId: string, body: CustomFieldInput) => api.put<DocumentType>(t(tenant, `/document-types/${typeId}/fields`), body),
  deleteField: (typeId: string, key: string) => api.del<DocumentType>(t(tenant, `/document-types/${typeId}/fields/${encodeURIComponent(key)}`)),

  // templates
  templates: (includeArchived = false) => api.get<Template[]>(t(tenant, '/templates'), { archived: includeArchived ? '1' : undefined }),
  createTemplate: (body: TemplateInput) => api.post<Template>(t(tenant, '/templates'), body),
  updateTemplate: (id: string, body: TemplateInput) => api.put<Template>(t(tenant, `/templates/${id}`), body),
  archiveTemplate: (id: string, archived: boolean) => api.post<void>(t(tenant, `/templates/${id}/archive`), { archived }),

  // contas de serviço
  serviceAccounts: () => api.get<ServiceAccount[]>(t(tenant, '/service-accounts')),
  createServiceAccount: (body: { name: string; description?: string | null }) => api.post<ServiceAccount>(t(tenant, '/service-accounts'), body),
  updateServiceAccount: (id: string, body: { name?: string; description?: string | null }) => api.patch<ServiceAccount>(t(tenant, `/service-accounts/${id}`), body),
  setServiceAccountDisabled: (id: string, disabled: boolean) => api.post<void>(t(tenant, `/service-accounts/${id}/disable`), { disabled }),
  deleteServiceAccount: (id: string) => api.del<void>(t(tenant, `/service-accounts/${id}`)),
  createKey: (saId: string, body: { name: string; capability: 'read' | 'read_propose'; spaceIds: string[]; expiresInDays?: number | null }) =>
    api.post<CreatedApiKey>(t(tenant, `/service-accounts/${saId}/keys`), body),
  revokeKey: (id: string) => api.post<void>(t(tenant, `/api-keys/${id}/revoke`)),
  rotateKey: (id: string) => api.post<CreatedApiKey>(t(tenant, `/api-keys/${id}/rotate`)),

  // auditoria e analytics
  audit: (q: AuditQuery) => api.get<AuditEvent[]>(t(tenant, '/audit'), q as Record<string, string | number | undefined>),
  auditExportUrl: (format: 'csv' | 'json', q: Omit<AuditQuery, 'before' | 'limit'>) => {
    const p = new URLSearchParams({ format });
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
    return `${t(tenant, '/audit/export')}?${p.toString()}`;
  },
  analytics: (days: number) => api.get<Analytics>(t(tenant, '/analytics'), { days }),

  // importação / exportação
  createImportUpload: (filename: string, contentType: string) => api.post<{ key: string; uploadUrl: string; headers?: Record<string, string> }>(t(tenant, '/imports/uploads'), { filename, contentType }),
  startImport: (body: { spaceId: string; collectionId?: string | null; typeId: string; files: { key: string; filename: string }[] }) => api.post<{ jobId: string }>(t(tenant, '/imports'), body),
  exportTenant: () => api.post<{ jobId: string }>(t(tenant, '/exports/tenant')),
  jobs: () => api.get<JobRow[]>(t(tenant, '/jobs')),
  job: (id: string) => api.get<JobRow>(t(tenant, `/jobs/${id}`)),

  // pedidos de acesso
  accessRequests: (all = false) => api.get<AccessRequestRow[]>(t(tenant, '/access-requests'), { status: all ? 'all' : undefined }),
  decideAccessRequest: (id: string, approve: boolean, role: SpaceRole = 'reader') => api.post<void>(t(tenant, `/access-requests/${id}/decide`), { approve, role }),

  // acesso emergencial
  emergencyAccess: () => api.get<EmergencyAccessEntry[]>(t(tenant, '/emergency-access')),
  revokeEmergency: (id: string) => api.post<void>(t(tenant, `/emergency-access/${id}/revoke`)),
});
export type AdminApi = ReturnType<typeof adminApi>;

// ───────── Plataforma ─────────
export interface PlatformTenant {
  id: string; slug: string; name: string; status: 'active' | 'suspended' | 'pending_deletion' | string; quotas: Partial<Quotas>;
  /** ISO */
  createdAt: string; deletionScheduledAt: string | null; users: number; documents: number; storageBytes: number; mcpReads30d: number;
}
export interface Quotas { maxStorageMb: number; maxUsers: number; maxDocuments: number; mcpRequestsPerMinute: number }
export const DEFAULT_QUOTAS: Quotas = { maxStorageMb: 5120, maxUsers: 500, maxDocuments: 20000, mcpRequestsPerMinute: 120 };

export const platformApi = {
  tenants: () => api.get<PlatformTenant[]>('/api/platform/tenants'),
  createTenant: (body: { name: string; slug?: string; ownerEmail: string }) => api.post<{ id: string; slug: string; name: string; devToken?: string }>('/api/platform/tenants', body),
  setStatus: (id: string, status: 'active' | 'suspended') => api.post<void>(`/api/platform/tenants/${id}/status`, { status }),
  setQuotas: (id: string, quotas: Partial<Quotas>) => api.put<void>(`/api/platform/tenants/${id}/quotas`, quotas),
  scheduleDeletion: (id: string) => api.post<{ purgeAt: string }>(`/api/platform/tenants/${id}/deletion`),
  cancelDeletion: (id: string) => api.del<void>(`/api/platform/tenants/${id}/deletion`),
  emergencyAccess: (id: string, reason: string, hours: number) => api.post<{ id: string; expiresAt: string }>(`/api/platform/tenants/${id}/emergency-access`, { reason, hours }),
  revokeEmergency: (id: string) => api.post<void>(`/api/platform/emergency-access/${id}/revoke`),
  audit: (q: PlatformAuditQuery = {}) => api.get<AuditPage>('/api/platform/audit', q as Record<string, string | number | undefined>),
  templates: (includeArchived = false) => api.get<Template[]>('/api/platform/templates', { archived: includeArchived ? '1' : undefined }),
  archiveTemplate: (id: string, archived: boolean) => api.post<void>(`/api/platform/templates/${id}/archive`, { archived }),
  createTemplate: (body: TemplateInput) => api.post<{ id: string }>('/api/platform/templates', body),
  updateTemplate: (id: string, body: TemplateInput) => api.put<{ id: string }>(`/api/platform/templates/${id}`, body),
};

/** Datas do Postgres via `execute` vêm como "2026-12-29 02:55:42.24+00" — normaliza para ISO */
export function pgDate(s: string | null | undefined): string | null {
  if (!s) return null;
  return s.includes('T') ? s : s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');
}
