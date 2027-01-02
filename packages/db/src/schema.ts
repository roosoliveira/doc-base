/**
 * Schema do DocBase (todas as fases). Vocabulário em CONTEXT.md.
 * Tabelas com `tenantId` têm RLS (ver migrations/1000_rls.sql).
 * Tabelas globais (auth, oauth, tenants) são acessadas apenas pelo pool de sistema.
 */
import {
  pgTable, type AnyPgColumn, uuid, text, timestamp, boolean, integer, jsonb, bigserial, customType,
  uniqueIndex, index, primaryKey, bigint, smallint,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const EMBEDDING_DIM = 1024;

const vector = customType<{ data: number[]; driverData: string }>({
  dataType: () => `vector(${EMBEDDING_DIM})`,
  toDriver: (v) => `[${v.join(',')}]`,
  fromDriver: (v) => JSON.parse(v as string),
});
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const tenantId = () => uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// ───────────────────────── Auth (Better Auth) — global ─────────────────────────
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  locale: text('locale').notNull().default('pt-BR'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const accounts = pgTable('accounts', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────── Plataforma / Empresa ─────────────────────────
export const tenants = pgTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  status: text('status', { enum: ['active', 'suspended', 'pending_deletion'] }).notNull().default('active'),
  deletionScheduledAt: timestamp('deletion_scheduled_at', { withTimezone: true }),
  /** { logoImageId?, faviconImageId?, accentColor? } */
  theme: jsonb('theme').$type<TenantTheme>().notNull().default({}),
  /** Quotas definidas pelo Super-admin */
  quotas: jsonb('quotas').$type<TenantQuotas>().notNull().default({}),
  defaultLanguage: text('default_language').notNull().default('pt-BR'),
  auditRetentionDays: integer('audit_retention_days').notNull().default(365),
  createdAt: createdAt(),
});
export type TenantTheme = { logoImageId?: string; faviconImageId?: string; accentColor?: string };
export type TenantQuotas = {
  maxStorageMb?: number; maxUsers?: number; maxDocuments?: number; mcpRequestsPerMinute?: number;
};

export const memberships = pgTable('memberships', {
  id: id(),
  tenantId: tenantId(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['owner', 'admin', 'member'] }).notNull().default('member'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('memberships_tenant_user').on(t.tenantId, t.userId), index('memberships_user').on(t.userId)]);

export const invitations = pgTable('invitations', {
  id: id(),
  tenantId: tenantId(),
  email: text('email').notNull(),
  role: text('role', { enum: ['owner', 'admin', 'member'] }).notNull().default('member'),
  tokenHash: text('token_hash').notNull().unique(),
  invitedBy: text('invited_by').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const groups = pgTable('groups', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  description: text('description'),
  externalId: text('external_id'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('groups_tenant_name').on(t.tenantId, t.name)]);

export const groupMembers = pgTable('group_members', {
  tenantId: tenantId(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index('group_members_user').on(t.userId)]);

export const serviceAccounts = pgTable('service_accounts', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const apiKeys = pgTable('api_keys', {
  id: id(),
  tenantId: tenantId(),
  serviceAccountId: uuid('service_account_id').notNull().references(() => serviceAccounts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  capability: text('capability', { enum: ['read', 'read_propose'] }).notNull().default('read'),
  /** Espaços permitidos. Vazio = nenhum. ['*'] não é permitido: escopo é sempre explícito. */
  spaceIds: uuid('space_ids').array().notNull().default(sql`'{}'::uuid[]`),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const emergencyAccess = pgTable('emergency_access', {
  id: id(),
  tenantId: tenantId(),
  superAdminId: text('super_admin_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
});

// ───────────────────────── Tipos e metadados ─────────────────────────
export const documentTypes = pgTable('document_types', {
  id: id(),
  tenantId: tenantId(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  icon: text('icon'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('document_types_tenant_key').on(t.tenantId, t.key)]);

export const customFields = pgTable('custom_fields', {
  id: id(),
  tenantId: tenantId(),
  documentTypeId: uuid('document_type_id').notNull().references(() => documentTypes.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  label: text('label').notNull(),
  fieldType: text('field_type', { enum: ['text', 'number', 'date', 'select', 'multiselect', 'boolean', 'url'] }).notNull(),
  options: jsonb('options').$type<string[]>().notNull().default([]),
  required: boolean('required').notNull().default(false),
  position: integer('position').notNull().default(0),
}, (t) => [uniqueIndex('custom_fields_type_key').on(t.documentTypeId, t.key)]);

// ───────────────────────── Organização ─────────────────────────
export const spaces = pgTable('spaces', {
  id: id(),
  tenantId: tenantId(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  icon: text('icon'),
  position: integer('position').notNull().default(0),
  /** Site Público: { enabled, slug, domain?, theme? } */
  publicSite: jsonb('public_site').$type<PublicSiteConfig>().notNull().default({ enabled: false }),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('spaces_tenant_slug').on(t.tenantId, t.slug)]);
export type PublicSiteConfig = {
  enabled: boolean; slug?: string; domain?: string | null;
  theme?: { accentColor?: string; font?: 'inter' | 'serif' | 'mono'; logoImageId?: string; title?: string };
};

export const collections = pgTable('collections', {
  id: id(),
  tenantId: tenantId(),
  spaceId: uuid('space_id').notNull().references(() => spaces.id, { onDelete: 'cascade' }),
  /** Coleção-pai (subcoleções, D8.1). Pai no mesmo Espaço; profundidade validada por gatilho (1005). */
  parentId: uuid('parent_id').references((): AnyPgColumn => collections.id),
  /** 1 = Coleção de topo; até MAX_COLLECTION_DEPTH. Mantido pelo banco. */
  depth: integer('depth').notNull().default(1),
  name: text('name').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('collections_space').on(t.spaceId), index('collections_parent').on(t.parentId)]);

/**
 * Regras de acesso. Em Espaço: concedem papel. Em Coleção/Documento: se existir
 * alguma regra no recurso, ele fica restrito aos principais listados (herança só restringe).
 */
export const accessRules = pgTable('access_rules', {
  id: id(),
  tenantId: tenantId(),
  resourceType: text('resource_type', { enum: ['space', 'collection', 'document'] }).notNull(),
  resourceId: uuid('resource_id').notNull(),
  principalType: text('principal_type', { enum: ['user', 'group', 'service_account'] }).notNull(),
  principalId: text('principal_id').notNull(),
  role: text('role', { enum: ['reader', 'editor', 'approver'] }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('access_rules_unique').on(t.resourceType, t.resourceId, t.principalType, t.principalId),
  index('access_rules_resource').on(t.resourceId),
]);

export const accessRequests = pgTable('access_requests', {
  id: id(),
  tenantId: tenantId(),
  spaceId: uuid('space_id').notNull().references(() => spaces.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  message: text('message'),
  status: text('status', { enum: ['pending', 'approved', 'denied'] }).notNull().default('pending'),
  decidedBy: text('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export type ApprovalStep = {
  name: string;
  /** Vazio = qualquer aprovador (papel approver) do Espaço */
  userIds: string[];
  groupIds: string[];
  minApprovals: number;
};
export const approvalPolicies = pgTable('approval_policies', {
  id: id(),
  tenantId: tenantId(),
  resourceType: text('resource_type', { enum: ['space', 'collection'] }).notNull(),
  resourceId: uuid('resource_id').notNull(),
  steps: jsonb('steps').$type<ApprovalStep[]>().notNull(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('approval_policies_resource').on(t.resourceType, t.resourceId)]);

// ───────────────────────── Documentos ─────────────────────────
export const documents = pgTable('documents', {
  id: id(),
  tenantId: tenantId(),
  spaceId: uuid('space_id').notNull().references(() => spaces.id, { onDelete: 'cascade' }),
  collectionId: uuid('collection_id').references(() => collections.id, { onDelete: 'set null' }),
  typeId: uuid('type_id').notNull().references(() => documentTypes.id),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'set null' }),
  slug: text('slug').notNull(),
  defaultLanguage: text('default_language').notNull().default('pt-BR'),
  position: integer('position').notNull().default(0),
  reviewIntervalDays: integer('review_interval_days'),
  reviewDueAt: timestamp('review_due_at', { withTimezone: true }),
  status: text('status', { enum: ['active', 'archived', 'trashed'] }).notNull().default('active'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  trashedAt: timestamp('trashed_at', { withTimezone: true }),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
  templateId: uuid('template_id'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('documents_space').on(t.spaceId), uniqueIndex('documents_tenant_slug').on(t.tenantId, t.slug)]);

/** Tradução (variante de idioma). Todo Documento tem ao menos a variante do idioma padrão. */
export const documentVariants = pgTable('document_variants', {
  id: id(),
  tenantId: tenantId(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  title: text('title').notNull(),
  publishedVersionId: uuid('published_version_id'),
  draftVersionId: uuid('draft_version_id'),
  publishedNumber: integer('published_number').notNull().default(0),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('variants_doc_lang').on(t.documentId, t.language)]);

export type DocMetadata = {
  tags?: string[];
  audience?: 'internal' | 'external' | 'customer';
  criticality?: 'low' | 'medium' | 'high' | 'critical';
  custom?: Record<string, unknown>;
};

export const versions = pgTable('versions', {
  id: id(),
  tenantId: tenantId(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').notNull().references(() => documentVariants.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  /** Número sequencial atribuído na publicação (v1, v2…) */
  number: integer('number'),
  state: text('state', { enum: ['draft', 'in_review', 'published', 'superseded'] }).notNull().default('draft'),
  title: text('title').notNull(),
  contentJson: jsonb('content_json').notNull(),
  contentMd: text('content_md').notNull().default(''),
  metadata: jsonb('metadata').$type<DocMetadata>().notNull().default({}),
  changeNote: text('change_note'),
  authorId: text('author_id').references(() => users.id, { onDelete: 'set null' }),
  /** Último usuário que editou (para impedir autoaprovação considera-se todos os editores) */
  editorIds: text('editor_ids').array().notNull().default(sql`'{}'::text[]`),
  aiProposed: boolean('ai_proposed').notNull().default(false),
  proposedByServiceAccountId: uuid('proposed_by_service_account_id'),
  baseVersionId: uuid('base_version_id'),
  policySnapshot: jsonb('policy_snapshot').$type<ApprovalStep[]>(),
  currentStep: integer('current_step').notNull().default(0),
  reviewRound: integer('review_round').notNull().default(0),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  submittedBy: text('submitted_by'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  ydoc: bytea('ydoc'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('versions_variant').on(t.variantId), index('versions_document').on(t.documentId)]);

export const decisions = pgTable('decisions', {
  id: id(),
  tenantId: tenantId(),
  versionId: uuid('version_id').notNull().references(() => versions.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  step: integer('step').notNull(),
  /** Rodada de submissão (incrementa a cada envio para revisão) */
  round: integer('round').notNull().default(1),
  userId: text('user_id').notNull().references(() => users.id),
  decision: text('decision', { enum: ['approve', 'reject'] }).notNull(),
  comment: text('comment'),
  createdAt: createdAt(),
});

export const comments = pgTable('comments', {
  id: id(),
  tenantId: tenantId(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').references(() => documentVariants.id, { onDelete: 'cascade' }),
  versionId: uuid('version_id').references(() => versions.id, { onDelete: 'set null' }),
  kind: text('kind', { enum: ['inline', 'general', 'suggestion'] }).notNull(),
  /** inline: { quote, from, to } */
  anchor: jsonb('anchor').$type<{ quote: string; from?: number; to?: number } | null>(),
  body: text('body').notNull(),
  authorId: text('author_id').notNull().references(() => users.id),
  parentId: uuid('parent_id'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: text('resolved_by'),
  createdAt: createdAt(),
}, (t) => [index('comments_document').on(t.documentId)]);

export const commentMentions = pgTable('comment_mentions', {
  tenantId: tenantId(),
  commentId: uuid('comment_id').notNull().references(() => comments.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  seenAt: timestamp('seen_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.commentId, t.userId] })]);

/** Links entre documentos, derivados da versão publicada de cada variante */
export const docLinks = pgTable('doc_links', {
  tenantId: tenantId(),
  sourceDocumentId: uuid('source_document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  targetDocumentId: uuid('target_document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.sourceDocumentId, t.targetDocumentId] }), index('doc_links_target').on(t.targetDocumentId)]);

export const images = pgTable('images', {
  id: id(),
  tenantId: tenantId(),
  /** null = imagem da Empresa (logo, favicon) */
  documentId: uuid('document_id').references(() => documents.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  originalMime: text('original_mime').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  width: integer('width'),
  height: integer('height'),
  altText: text('alt_text'),
  altSuggested: text('alt_suggested'),
  status: text('status', { enum: ['pending', 'ready', 'failed'] }).notNull().default('pending'),
  uploadedBy: text('uploaded_by'),
  createdAt: createdAt(),
});

// ───────────────────────── Templates ─────────────────────────
export const templates = pgTable('templates', {
  id: id(),
  /** null = template da Plataforma */
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  documentTypeKey: text('document_type_key').notNull(),
  contentJson: jsonb('content_json').notNull(),
  metadataDefaults: jsonb('metadata_defaults').$type<DocMetadata>().notNull().default({}),
  requiredFields: text('required_fields').array().notNull().default(sql`'{}'::text[]`),
  currentVersion: integer('current_version').notNull().default(1),
  createdBy: text('created_by'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const templateVersions = pgTable('template_versions', {
  id: id(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  templateId: uuid('template_id').notNull().references(() => templates.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  name: text('name').notNull(),
  contentJson: jsonb('content_json').notNull(),
  metadataDefaults: jsonb('metadata_defaults').$type<DocMetadata>().notNull().default({}),
  requiredFields: text('required_fields').array().notNull().default(sql`'{}'::text[]`),
  createdBy: text('created_by'),
  createdAt: createdAt(),
});

// ───────────────────────── Busca e IA ─────────────────────────
export const chunks = pgTable('chunks', {
  id: id(),
  tenantId: tenantId(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').notNull().references(() => documentVariants.id, { onDelete: 'cascade' }),
  versionId: uuid('version_id').notNull().references(() => versions.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  ordinal: integer('ordinal').notNull(),
  headingPath: text('heading_path').array().notNull().default(sql`'{}'::text[]`),
  anchor: text('anchor'),
  content: text('content').notNull(),
  contentHash: text('content_hash').notNull(),
  tsv: tsvector('tsv'),
  embedding: vector('embedding'),
}, (t) => [index('chunks_document').on(t.documentId)]);

/** Cache de embeddings por hash de conteúdo (controle de custo) */
export const embeddingCache = pgTable('embedding_cache', {
  provider: text('provider').notNull(),
  contentHash: text('content_hash').notNull(),
  embedding: vector('embedding').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.provider, t.contentHash] })]);

export const searchQueries = pgTable('search_queries', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: tenantId(),
  actorType: text('actor_type').notNull(),
  actorId: text('actor_id'),
  source: text('source', { enum: ['ui', 'mcp', 'api'] }).notNull(),
  query: text('query').notNull(),
  filters: jsonb('filters').notNull().default({}),
  resultCount: integer('result_count').notNull(),
  createdAt: createdAt(),
}, (t) => [index('search_queries_tenant_created').on(t.tenantId, t.createdAt)]);

export const documentViews = pgTable('document_views', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: tenantId(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  actorType: text('actor_type').notNull(),
  actorId: text('actor_id'),
  source: text('source', { enum: ['ui', 'mcp', 'api', 'public'] }).notNull(),
  createdAt: createdAt(),
}, (t) => [index('document_views_doc').on(t.documentId)]);

// ───────────────────────── Auditoria ─────────────────────────
export const auditEvents = pgTable('audit_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  /** null = evento de plataforma */
  tenantId: uuid('tenant_id'),
  actorType: text('actor_type', { enum: ['user', 'service_account', 'system', 'super_admin', 'anonymous'] }).notNull(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  resourceType: text('resource_type'),
  resourceId: text('resource_id'),
  data: jsonb('data').notNull().default({}),
  ip: text('ip'),
  createdAt: createdAt(),
}, (t) => [index('audit_tenant_created').on(t.tenantId, t.createdAt)]);

// ───────────────────────── OAuth para MCP — global ─────────────────────────
export const oauthClients = pgTable('oauth_clients', {
  id: id(),
  clientId: text('client_id').notNull().unique(),
  clientName: text('client_name').notNull(),
  redirectUris: text('redirect_uris').array().notNull(),
  createdAt: createdAt(),
});

export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  codeChallenge: text('code_challenge').notNull(),
  redirectUri: text('redirect_uri').notNull(),
  scope: text('scope').notNull(),
  resource: text('resource'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

export const oauthTokens = pgTable('oauth_tokens', {
  id: id(),
  accessHash: text('access_hash').notNull().unique(),
  refreshHash: text('refresh_hash').unique(),
  clientId: text('client_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  scope: text('scope').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
});

// ───────────────────────── Import/Export ─────────────────────────
export const jobsTable = pgTable('jobs', {
  id: id(),
  tenantId: tenantId(),
  kind: text('kind', { enum: ['import', 'export_tenant', 'export_document_pdf'] }).notNull(),
  status: text('status', { enum: ['queued', 'running', 'done', 'failed'] }).notNull().default('queued'),
  input: jsonb('input').notNull().default({}),
  result: jsonb('result'),
  storageKey: text('storage_key'),
  error: text('error'),
  requestedBy: text('requested_by'),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

/** Contador simples por janela para rate limit do MCP (fallback quando Redis indisponível) */
export const rateCounters = pgTable('rate_counters', {
  key: text('key').notNull(),
  window: bigint('window', { mode: 'number' }).notNull(),
  count: smallint('count').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.key, t.window] })]);
