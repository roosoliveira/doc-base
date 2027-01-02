/** Formatos de resposta da API (espelham os serviços em packages/core/src). */
import type { PMNode } from '@docbase/shared';

export type TenantRole = 'owner' | 'admin' | 'member';
export type SpaceRole = 'reader' | 'editor' | 'approver';
export type Audience = 'internal' | 'external' | 'customer';
export type Criticality = 'low' | 'medium' | 'high' | 'critical';
export type FieldType = 'text' | 'number' | 'date' | 'select' | 'multiselect' | 'boolean';

export interface TenantTheme { logoImageId?: string | null; faviconImageId?: string | null; accentColor?: string | null }

export interface MeUser { id: string; name: string; email: string; image?: string | null; isSuperAdmin: boolean; locale?: string | null }
export interface MyTenant { id: string; slug: string; name: string; role: TenantRole; theme: TenantTheme | null; status?: string }
export interface Me { user: MeUser; tenants: MyTenant[] }

export interface Tenant {
  id: string; slug: string; name: string; theme: TenantTheme | null; defaultLanguage: string;
  quotas?: Record<string, number>; myRole: TenantRole; emergency?: boolean; languages?: { code: string; name: string }[];
  status?: string; deletionScheduledAt?: string | null;
}

export interface DocMetadata { tags?: string[]; audience?: Audience; criticality?: Criticality; custom?: Record<string, unknown> }

export interface Space {
  id: string; slug: string; name: string; description: string | null; icon: string | null; position?: number;
  publicSite?: { enabled: boolean; slug?: string; domain?: string | null; theme?: Record<string, unknown> } | null;
  archivedAt?: string | null; level: number; documentCount?: number;
}

export interface Collection {
  id: string; spaceId: string; name: string; description: string | null; position: number; level: number;
  /** Coleção-pai (subcoleções, até MAX_COLLECTION_DEPTH níveis) */
  parentId: string | null; depth: number;
  /** nomes do topo até ela */
  path: string[];
}

export interface TreeDoc {
  id: string; slug: string; collectionId: string | null; position: number; status: string; reviewDueAt: string | null;
  title: string; typeKey: string; typeName: string; typeIcon: string | null; published: boolean; hasDraft: boolean;
  publishedNumber: number; level: number;
}
export interface SpaceTree { space: Space; collections: (Collection & { documents: TreeDoc[] })[]; documents: TreeDoc[] }

export interface CustomField { id: string; key: string; label: string; fieldType: FieldType; options: string[]; required: boolean; position: number; documentTypeId: string }
export interface DocumentType { id: string; key: string; name: string; description: string | null; icon: string | null; archivedAt?: string | null; tenantId?: string | null; fields: CustomField[] }

export interface DocVariant { id: string; language: string; title: string; publishedNumber: number; published: boolean; hasDraft: boolean }

export type VersionState = 'draft' | 'in_review' | 'published' | 'superseded';

export interface DocumentFull {
  id: string; slug: string; status: 'active' | 'archived' | 'trashed'; spaceId: string;
  space: { id: string; name: string; slug: string }; collection: { id: string; name: string; path: { id: string; name: string }[] } | null;
  type: Omit<DocumentType, 'fields'>; owner: { id: string; name: string; email: string } | null;
  defaultLanguage: string; reviewIntervalDays: number | null; reviewDueAt: string | null; reviewOverdue: boolean;
  archivedAt: string | null; trashedAt: string | null; createdAt: string; updatedAt: string; templateId: string | null;
  language: string; languageFallback: boolean; variants: DocVariant[]; title: string;
  published: { id: string; number: number; title: string; contentJson: PMNode; contentMd: string; metadata: DocMetadata; publishedAt: string; changeNote: string | null } | null;
  draft: { id: string; state: VersionState; title: string; updatedAt: string; aiProposed: boolean; submittedAt: string | null; editorIds: string[] } | null;
  level: number; canEdit: boolean; canApprove: boolean;
}

export interface Version {
  id: string; documentId: string; variantId: string; language: string; title: string; contentJson: PMNode; contentMd: string | null;
  metadata: DocMetadata; state: VersionState; number: number | null; changeNote: string | null; authorId: string | null;
  editorIds: string[]; aiProposed: boolean; publishedAt: string | null; submittedAt: string | null; createdAt: string; updatedAt: string;
  baseVersionId?: string | null;
}

export interface HistoryEntry {
  id: string; number: number | null; state: VersionState; title: string; changeNote: string | null; publishedAt: string | null;
  submittedAt: string | null; createdAt: string; updatedAt: string; authorId: string | null; authorName: string | null; aiProposed: boolean;
}

export interface DiffResult {
  from: { id: string; number: number | null; state: VersionState; title: string };
  to: { id: string; number: number | null; state: VersionState; title: string };
  titleChanged: boolean; metadataChanged: boolean; metadata: { from: DocMetadata; to: DocMetadata };
  hunks: { type: 'added' | 'removed' | 'same'; value: string }[];
}

export interface ApprovalStep { name: string; userIds: string[]; groupIds: string[]; minApprovals: number }
export interface ReviewStep extends ApprovalStep { index: number; approvals: number; status: 'approved' | 'current' | 'pending' }
export interface Decision { id: string; step: number; round: number; decision: 'approve' | 'reject'; comment: string | null; createdAt: string; userId: string; userName: string }
export type ReviewStatus =
  | { state: 'none' }
  | {
    state: VersionState; versionId: string; changeNote: string | null; submittedAt: string | null; submittedBy: string | null; aiProposed: boolean;
    steps: ReviewStep[]; currentStep: number; round: number; decisions: Decision[]; canDecide: boolean; cannotDecideReason?: string;
  };

export interface Comment {
  id: string; kind: 'inline' | 'general' | 'suggestion'; anchor: { quote: string; from?: number; to?: number } | null; body: string;
  parentId: string | null; versionId: string | null; resolvedAt: string | null; createdAt: string; authorId: string; authorName: string;
}

export interface Backlink { id: string; slug: string; title: string; spaceName: string }
export type ResolvedLinks = Record<string, { restricted: boolean; title?: string; slug?: string }>;
export interface FoundDoc { id: string; slug: string; title: string; spaceName: string }

export interface ListedDoc {
  id: string; slug: string; spaceId: string; spaceName: string; collectionId: string | null; collectionPath: string[]; title: string; typeKey: string; typeName: string;
  language: string; version: number | null; publishedAt: string | null; metadata: DocMetadata | null; ownerId: string | null; ownerName: string | null;
  reviewDueAt: string | null; reviewOverdue: boolean; updatedAt: string; hasDraft: boolean;
}

export interface TrashItem { id: string; slug: string; trashedAt: string; title: string; spaceName: string; purgeAt: string }

export interface Pending {
  reviews: { id: string; documentId: string; language: string; title: string; changeNote: string | null; submittedAt: string; aiProposed: boolean; currentStep: number; slug: string; spaceName: string; submittedByName: string | null; stepName?: string; waitingDays: number }[];
  overdue: { id: string; slug: string; title: string; reviewDueAt: string; spaceName: string }[];
  suggestions: { id: string; documentId: string; slug: string; title: string; body: string; createdAt: string; authorName: string }[];
  mentions: { id: string; documentId: string; slug: string; title: string; body: string; kind: string; createdAt: string; authorName: string }[];
  drafts: { id: string; documentId: string; slug: string; title: string; state: VersionState; language: string; updatedAt: string; rejectionComment: string | null }[];
  accessRequests: { id: string; spaceId: string; spaceName: string; userName: string; userEmail: string; message: string | null; createdAt: string }[];
  counts: { reviews: number; overdue: number; suggestions: number; mentions: number; accessRequests: number };
}

export interface SearchInput {
  query: string; spaceIds?: string[]; typeKeys?: string[]; tags?: string[]; audience?: Audience; criticality?: Criticality;
  language?: string; custom?: Record<string, unknown>; limit?: number;
}
export interface SearchHit {
  chunkId: string; documentId: string; slug: string; title: string; headingPath: string[]; content: string; score: number;
  spaceId: string; spaceName: string; typeKey: string; typeName: string; language: string; version: number;
  metadata: DocMetadata | null; reviewOverdue: boolean; publishedAt: string;
}

export interface Template {
  id: string; tenantId: string | null; spaceId: string | null; name: string; description: string | null; documentTypeKey: string;
  contentJson: PMNode; metadataDefaults: DocMetadata; requiredFields: string[]; currentVersion: number; archivedAt: string | null;
  level: 'platform' | 'tenant' | 'space'; createdAt?: string; updatedAt?: string;
}

export interface ImageInfo { id: string; documentId: string | null; mime: string; width: number | null; height: number | null; sizeBytes: number; altText: string | null; altSuggested: string | null; status: string }

export interface Member { id: string; userId: string; name: string; email: string; image: string | null; role: TenantRole; createdAt: string }
export interface Group { id: string; name: string; description: string | null; externalId?: string | null; memberCount: number }
export interface ServiceAccountLite { id: string; name: string; description?: string | null; disabledAt?: string | null }

export type PrincipalType = 'user' | 'group' | 'service_account';
export interface AccessRule { principalType: PrincipalType; principalId: string; role: SpaceRole; principalName?: string }
export interface AccessRules { resourceType: 'space' | 'collection' | 'document'; resourceId: string; restricted: boolean; rules: AccessRule[] }
export interface MyAccess { level: number; role: SpaceRole | null; canEdit: boolean; canApprove: boolean }

/** result de importação: { created: ImportCreatedDoc[]; errors: { file, error }[] } */
export interface ImportCreatedDoc { documentId: string; slug?: string; title: string; source: string }
export interface Job { id: string; type?: string; status: 'queued' | 'running' | 'done' | 'failed' | string; result?: any; error?: string | null; downloadUrl?: string | null; createdAt?: string }

export interface McpConnection { id: string; clientName: string; tenantName: string; tenantId?: string; scope?: string; createdAt: string; lastUsedAt: string | null; expiresAt: string | null }

export interface Invitation { email: string; role: TenantRole; tenantName: string }
export interface RequestableSpace { id: string; name: string; icon: string | null }
export interface AuthorizeInfo { clientName: string; scope: string | string[]; tenants: { id: string; name: string; slug: string }[] }
