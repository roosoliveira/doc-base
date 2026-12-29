/** Templates em 3 níveis: Plataforma → Empresa → Espaço (D22). Versionados, sem aprovação. */
import { randomUUID } from 'node:crypto';
import { templates, templateVersions, systemDb, type DocMetadata } from '@docbase/db';
import { and, eq, isNull, or, desc, asc } from 'drizzle-orm';
import { notFound, forbidden } from '@docbase/shared';
import type { PMNode } from '@docbase/shared/editor';
import type { Ctx } from './context.js';
import { requireAdmin, actingUserId } from './context.js';
import { audit, auditSystem } from './audit.js';
import { requireSpaceRole } from './access.js';

export interface TemplateInput { name: string; description?: string | null; documentTypeKey: string; contentJson: PMNode; metadataDefaults: DocMetadata; requiredFields: string[]; spaceId?: string | null }

/** Templates disponíveis para criar documentos num Espaço (plataforma + empresa + espaço) */
export async function listTemplates(c: Ctx, opts: { spaceId?: string; includeArchived?: boolean } = {}) {
  if (opts.spaceId) await requireSpaceRole(c, opts.spaceId, 1);
  const rows = await c.tx.select().from(templates)
    .where(and(opts.includeArchived ? undefined : isNull(templates.archivedAt),
      opts.spaceId ? or(isNull(templates.spaceId), eq(templates.spaceId, opts.spaceId)) : undefined))
    .orderBy(asc(templates.name));
  return rows.map((t) => ({ ...t, level: t.tenantId === null ? 'platform' : t.spaceId ? 'space' : 'tenant' }));
}

export async function getTemplate(c: Ctx, id: string) {
  const [t] = await c.tx.select().from(templates).where(eq(templates.id, id));
  if (!t) throw notFound('Template');
  const vs = await c.tx.select({ id: templateVersions.id, number: templateVersions.number, name: templateVersions.name, createdAt: templateVersions.createdAt, createdBy: templateVersions.createdBy })
    .from(templateVersions).where(eq(templateVersions.templateId, id)).orderBy(desc(templateVersions.number));
  return { ...t, level: t.tenantId === null ? 'platform' : t.spaceId ? 'space' : 'tenant', versions: vs };
}

export async function createTemplate(c: Ctx, input: TemplateInput) {
  requireAdmin(c);
  const id = randomUUID();
  const by = actingUserId(c);
  await c.tx.insert(templates).values({ id, tenantId: c.tenantId, spaceId: input.spaceId ?? null, name: input.name, description: input.description ?? null, documentTypeKey: input.documentTypeKey, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: by });
  await c.tx.insert(templateVersions).values({ tenantId: c.tenantId, templateId: id, number: 1, name: input.name, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: by });
  await audit(c, 'template.created', 'template', id, { name: input.name });
  return getTemplate(c, id);
}

/** Atualizar cria nova versão do template. Documentos já criados NÃO mudam. */
export async function updateTemplate(c: Ctx, id: string, input: TemplateInput) {
  requireAdmin(c);
  const t = await getTemplate(c, id);
  if (t.tenantId === null) throw forbidden('Templates da Plataforma são geridos pelo Super-admin');
  const number = t.currentVersion + 1;
  const by = actingUserId(c);
  await c.tx.update(templates).set({ name: input.name, description: input.description ?? null, documentTypeKey: input.documentTypeKey, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, spaceId: input.spaceId ?? null, currentVersion: number, updatedAt: new Date() }).where(eq(templates.id, id));
  await c.tx.insert(templateVersions).values({ tenantId: c.tenantId, templateId: id, number, name: input.name, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: by });
  await audit(c, 'template.updated', 'template', id, { version: number });
  return getTemplate(c, id);
}

export async function archiveTemplate(c: Ctx, id: string, archived: boolean) {
  requireAdmin(c);
  const t = await getTemplate(c, id);
  if (t.tenantId === null) throw forbidden('Templates da Plataforma são geridos pelo Super-admin');
  await c.tx.update(templates).set({ archivedAt: archived ? new Date() : null }).where(eq(templates.id, id));
  await audit(c, archived ? 'template.archived' : 'template.unarchived', 'template', id);
}

// ───────── Plataforma ─────────
export async function systemUpsertPlatformTemplate(input: TemplateInput & { id?: string }, actorId: string | null) {
  const db = systemDb();
  if (input.id) {
    const [t] = await db.select().from(templates).where(and(eq(templates.id, input.id), isNull(templates.tenantId)));
    if (!t) throw notFound('Template');
    const number = t.currentVersion + 1;
    await db.update(templates).set({ name: input.name, description: input.description ?? null, documentTypeKey: input.documentTypeKey, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, currentVersion: number, updatedAt: new Date() }).where(eq(templates.id, input.id));
    await db.insert(templateVersions).values({ tenantId: null, templateId: input.id, number, name: input.name, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: actorId });
    return input.id;
  }
  const id = randomUUID();
  await db.insert(templates).values({ id, tenantId: null, name: input.name, description: input.description ?? null, documentTypeKey: input.documentTypeKey, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: actorId });
  await db.insert(templateVersions).values({ tenantId: null, templateId: id, number: 1, name: input.name, contentJson: input.contentJson, metadataDefaults: input.metadataDefaults, requiredFields: input.requiredFields, createdBy: actorId });
  return id;
}
export async function systemListPlatformTemplates(opts: { includeArchived?: boolean } = {}) {
  return systemDb().select().from(templates)
    .where(and(isNull(templates.tenantId), opts.includeArchived ? undefined : isNull(templates.archivedAt)))
    .orderBy(asc(templates.name));
}

/** Arquivar um template da Plataforma: some da criação de documentos; documentos já criados não mudam */
export async function systemArchivePlatformTemplate(id: string, archived: boolean, actorId: string) {
  const db = systemDb();
  const [t] = await db.select({ id: templates.id }).from(templates).where(and(eq(templates.id, id), isNull(templates.tenantId)));
  if (!t) throw notFound('Template');
  await db.update(templates).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(templates.id, id));
  await auditSystem({ tenantId: null, actorType: 'super_admin', actorId, action: archived ? 'template.archived' : 'template.unarchived', resourceType: 'template', resourceId: id });
}
