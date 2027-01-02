import { z } from 'zod';
import type { PMNode } from './editor/extensions.js';

/** JSON de documento TipTap/ProseMirror */
export const docJson = z.custom<PMNode>((v) => !!v && typeof v === 'object' && (v as any).type === 'doc', 'Conteúdo inválido');

export * from './chunker.js';
export type { PMNode } from './editor/extensions.js';

// ───────── papéis ─────────
export const TENANT_ROLES = ['owner', 'admin', 'member'] as const;
export type TenantRoleName = (typeof TENANT_ROLES)[number];
export const SPACE_ROLES = ['reader', 'editor', 'approver'] as const;
export type SpaceRole = (typeof SPACE_ROLES)[number];
/** 0 nenhum · 1 leitor · 2 editor · 3 aprovador (aprovador também edita) */
/** Níveis de Coleção aninhados: Espaço → C1 → … → C5 → Documento (D8.1). Espelhado no CHECK da migração 1005. */
export const MAX_COLLECTION_DEPTH = 5;

export const ROLE_LEVEL: Record<SpaceRole, number> = { reader: 1, editor: 2, approver: 3 };
export const levelToRole = (l: number): SpaceRole | null => (l >= 3 ? 'approver' : l === 2 ? 'editor' : l === 1 ? 'reader' : null);

// ───────── catálogos ─────────
export const LANGUAGES = [
  { code: 'pt-BR', name: 'Português (Brasil)', fts: 'portuguese' },
  { code: 'en', name: 'English', fts: 'english' },
  { code: 'es', name: 'Español', fts: 'spanish' },
] as const;
export const ftsConfig = (lang: string) => LANGUAGES.find((l) => l.code === lang)?.fts ?? 'simple';

export const AUDIENCES = ['internal', 'external', 'customer'] as const;
export const CRITICALITIES = ['low', 'medium', 'high', 'critical'] as const;
export const FIELD_TYPES = ['text', 'number', 'date', 'select', 'multiselect', 'boolean', 'url'] as const;

/** Catálogo padrão de Tipos de Documento, copiado para cada Empresa nova */
export const DEFAULT_DOCUMENT_TYPES = [
  { key: 'procedure', name: 'Procedimento', icon: 'list-checks', description: 'Passo a passo de como executar uma atividade.' },
  { key: 'tone_of_voice', name: 'Tom de voz', icon: 'megaphone', description: 'Como a empresa se comunica.' },
  { key: 'code_of_ethics', name: 'Código de ética', icon: 'scale', description: 'Princípios e condutas esperadas.' },
  { key: 'faq', name: 'FAQ', icon: 'circle-help', description: 'Perguntas frequentes.' },
  { key: 'policy', name: 'Política', icon: 'shield-check', description: 'Regras e diretrizes formais.' },
  { key: 'glossary', name: 'Glossário', icon: 'book-a', description: 'Termos e definições.' },
] as const;

// ───────── utilidades ─────────
export function slugify(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

export class DomainError extends Error {
  constructor(public code: 'not_found' | 'forbidden' | 'invalid' | 'conflict' | 'quota_exceeded' | 'unauthorized', message: string, public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = 'Recurso') => new DomainError('not_found', `${what} não encontrado`);
export const forbidden = (msg = 'Sem permissão') => new DomainError('forbidden', msg);
export const invalid = (msg: string, details?: unknown) => new DomainError('invalid', msg, details);
export const conflict = (msg: string) => new DomainError('conflict', msg);

// ───────── schemas de entrada (validados na API e no MCP) ─────────
export const metadataSchema = z.object({
  tags: z.array(z.string().min(1).max(60)).max(50).optional(),
  audience: z.enum(AUDIENCES).optional(),
  criticality: z.enum(CRITICALITIES).optional(),
  custom: z.record(z.unknown()).optional(),
}).strict();

export const approvalStepSchema = z.object({
  name: z.string().min(1).max(80),
  userIds: z.array(z.string()).default([]),
  groupIds: z.array(z.string().uuid()).default([]),
  minApprovals: z.number().int().min(1).max(20).default(1),
});

export const schemas = {
  createTenant: z.object({ name: z.string().min(2).max(120), slug: z.string().regex(/^[a-z0-9-]{2,60}$/).optional(), ownerEmail: z.string().email() }),
  updateTenant: z.object({
    name: z.string().min(2).max(120).optional(),
    defaultLanguage: z.string().optional(),
    theme: z.object({ logoImageId: z.string().uuid().nullable().optional(), faviconImageId: z.string().uuid().nullable().optional(), accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional() }).optional(),
  }),
  invite: z.object({ email: z.string().email(), role: z.enum(TENANT_ROLES).default('member') }),
  updateMember: z.object({ role: z.enum(TENANT_ROLES) }),
  group: z.object({ name: z.string().min(1).max(80), description: z.string().max(500).nullable().optional() }),
  groupMembers: z.object({ userIds: z.array(z.string()) }),
  space: z.object({ name: z.string().min(1).max(120), slug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(), description: z.string().max(1000).nullable().optional(), icon: z.string().max(40).nullable().optional() }),
  collection: z.object({ name: z.string().min(1).max(120), description: z.string().max(1000).nullable().optional(), parentId: z.string().uuid().nullable().optional() }),
  accessRules: z.object({
    rules: z.array(z.object({ principalType: z.enum(['user', 'group', 'service_account']), principalId: z.string(), role: z.enum(SPACE_ROLES) })),
  }),
  approvalPolicy: z.object({ steps: z.array(approvalStepSchema).min(1).max(10) }),
  documentType: z.object({ key: z.string().regex(/^[a-z0-9_]{2,40}$/), name: z.string().min(1).max(80), description: z.string().max(500).nullable().optional(), icon: z.string().max(40).nullable().optional() }),
  customField: z.object({
    key: z.string().regex(/^[a-z0-9_]{1,40}$/), label: z.string().min(1).max(80), fieldType: z.enum(FIELD_TYPES),
    options: z.array(z.string()).default([]), required: z.boolean().default(false), position: z.number().int().default(0),
  }),
  createDocument: z.object({
    spaceId: z.string().uuid(), collectionId: z.string().uuid().nullable().optional(), typeId: z.string().uuid(),
    title: z.string().min(1).max(200), language: z.string().optional(), templateId: z.string().uuid().optional(),
    placeholders: z.record(z.string()).optional(), ownerId: z.string().optional(), reviewIntervalDays: z.number().int().min(1).max(3650).nullable().optional(),
    metadata: metadataSchema.optional(), contentJson: docJson.optional(),
  }),
  updateDocument: z.object({
    collectionId: z.string().uuid().nullable().optional(), typeId: z.string().uuid().optional(), ownerId: z.string().nullable().optional(),
    reviewIntervalDays: z.number().int().min(1).max(3650).nullable().optional(), position: z.number().int().optional(),
    spaceId: z.string().uuid().optional(),
  }),
  saveDraft: z.object({ title: z.string().min(1).max(200).optional(), contentJson: docJson.optional(), metadata: metadataSchema.optional() }),
  submit: z.object({ changeNote: z.string().min(3).max(2000) }),
  decide: z.object({ decision: z.enum(['approve', 'reject']), comment: z.string().max(2000).optional() }),
  comment: z.object({
    kind: z.enum(['inline', 'general', 'suggestion']), body: z.string().min(1).max(5000),
    anchor: z.object({ quote: z.string().max(2000), from: z.number().optional(), to: z.number().optional() }).nullable().optional(),
    parentId: z.string().uuid().optional(), language: z.string().optional(),
  }),
  template: z.object({
    name: z.string().min(1).max(120), description: z.string().max(1000).nullable().optional(), documentTypeKey: z.string(),
    contentJson: docJson, metadataDefaults: metadataSchema.default({}), requiredFields: z.array(z.string()).default([]),
    spaceId: z.string().uuid().nullable().optional(),
  }),
  serviceAccount: z.object({ name: z.string().min(1).max(80), description: z.string().max(500).nullable().optional() }),
  apiKey: z.object({
    name: z.string().min(1).max(80), capability: z.enum(['read', 'read_propose']).default('read'),
    spaceIds: z.array(z.string().uuid()).min(1), expiresInDays: z.number().int().min(1).max(730).nullable().optional(),
  }),
  search: z.object({
    query: z.string().min(1).max(500), spaceIds: z.array(z.string().uuid()).optional(), collectionIds: z.array(z.string().uuid()).optional(), typeKeys: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(), audience: z.enum(AUDIENCES).optional(), criticality: z.enum(CRITICALITIES).optional(),
    language: z.string().optional(), custom: z.record(z.unknown()).optional(), limit: z.number().int().min(1).max(50).default(10),
  }),
  publicSite: z.object({
    enabled: z.boolean(), slug: z.string().regex(/^[a-z0-9-]{2,60}$/).optional(), domain: z.string().max(253).nullable().optional(),
    theme: z.object({ accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), font: z.enum(['inter', 'serif', 'mono']).optional(), logoImageId: z.string().uuid().optional(), title: z.string().max(120).optional() }).optional(),
  }),
  quotas: z.object({ maxStorageMb: z.number().int().positive().optional(), maxUsers: z.number().int().positive().optional(), maxDocuments: z.number().int().positive().optional(), mcpRequestsPerMinute: z.number().int().positive().optional() }),
  emergencyAccess: z.object({ reason: z.string().min(10).max(1000), hours: z.number().int().min(1).max(72) }),
};

export const DEFAULT_QUOTAS = { maxStorageMb: 5120, maxUsers: 500, maxDocuments: 20000, mcpRequestsPerMinute: 120 };
