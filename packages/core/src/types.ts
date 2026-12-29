/** Tipos de Documento e Campos Customizados (D8, D21) */
import { randomUUID } from 'node:crypto';
import { documentTypes, customFields, type DocMetadata } from '@docbase/db';
import { and, eq, isNull, asc, sql } from 'drizzle-orm';
import { conflict, invalid, notFound } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin } from './context.js';
import { audit } from './audit.js';

export async function listDocumentTypes(c: Ctx, includeArchived = false) {
  const types = await c.tx.select().from(documentTypes).where(includeArchived ? undefined : isNull(documentTypes.archivedAt)).orderBy(asc(documentTypes.name));
  const fields = await c.tx.select().from(customFields).orderBy(asc(customFields.position));
  return types.map((t) => ({ ...t, fields: fields.filter((f) => f.documentTypeId === t.id) }));
}

export async function getDocumentType(c: Ctx, id: string) {
  const [t] = await c.tx.select().from(documentTypes).where(eq(documentTypes.id, id));
  if (!t) throw notFound('Tipo de Documento');
  const fields = await c.tx.select().from(customFields).where(eq(customFields.documentTypeId, id)).orderBy(asc(customFields.position));
  return { ...t, fields };
}

export async function typeByKey(c: Ctx, key: string) {
  const [t] = await c.tx.select().from(documentTypes).where(eq(documentTypes.key, key));
  return t ?? null;
}

export async function createDocumentType(c: Ctx, input: { key: string; name: string; description?: string | null; icon?: string | null }) {
  requireAdmin(c);
  if (await typeByKey(c, input.key)) throw conflict('Chave de tipo já existe');
  const id = randomUUID();
  await c.tx.insert(documentTypes).values({ id, tenantId: c.tenantId, key: input.key, name: input.name, description: input.description ?? null, icon: input.icon ?? null });
  await audit(c, 'document_type.created', 'document_type', id, input);
  return getDocumentType(c, id);
}

export async function updateDocumentType(c: Ctx, id: string, input: { name?: string; description?: string | null; icon?: string | null; archived?: boolean }) {
  requireAdmin(c);
  const { archived, ...rest } = input;
  await c.tx.update(documentTypes).set({ ...rest, ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}) }).where(eq(documentTypes.id, id));
  await audit(c, 'document_type.updated', 'document_type', id, input);
  return getDocumentType(c, id);
}

export async function upsertCustomField(c: Ctx, typeId: string, input: { key: string; label: string; fieldType: any; options: string[]; required: boolean; position: number }) {
  requireAdmin(c);
  await getDocumentType(c, typeId);
  if ((input.fieldType === 'select' || input.fieldType === 'multiselect') && !input.options.length) throw invalid('Campos de seleção precisam de opções');
  await c.tx.insert(customFields).values({ id: randomUUID(), tenantId: c.tenantId, documentTypeId: typeId, ...input })
    .onConflictDoUpdate({ target: [customFields.documentTypeId, customFields.key], set: { label: input.label, fieldType: input.fieldType, options: input.options, required: input.required, position: input.position } });
  await audit(c, 'custom_field.upserted', 'document_type', typeId, input);
  return getDocumentType(c, typeId);
}

export async function deleteCustomField(c: Ctx, typeId: string, key: string) {
  requireAdmin(c);
  await c.tx.delete(customFields).where(and(eq(customFields.documentTypeId, typeId), eq(customFields.key, key)));
  await audit(c, 'custom_field.deleted', 'document_type', typeId, { key });
  return getDocumentType(c, typeId);
}

/**
 * Valida metadados contra os Campos Customizados do tipo.
 * `strictRequired` = na submissão para revisão os obrigatórios precisam estar preenchidos.
 */
export async function validateMetadata(c: Ctx, typeId: string, meta: DocMetadata, strictRequired: boolean, extraRequired: string[] = []) {
  const t = await getDocumentType(c, typeId);
  const custom = meta.custom ?? {};
  const errors: string[] = [];
  for (const key of Object.keys(custom)) if (!t.fields.some((f) => f.key === key)) errors.push(`Campo desconhecido: ${key}`);
  for (const f of t.fields) {
    const v = custom[f.key];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    if (empty) {
      if (strictRequired && (f.required || extraRequired.includes(f.key))) errors.push(`Campo obrigatório: ${f.label}`);
      continue;
    }
    const ok =
      f.fieldType === 'text' ? typeof v === 'string' :
      f.fieldType === 'number' ? typeof v === 'number' && Number.isFinite(v) :
      f.fieldType === 'boolean' ? typeof v === 'boolean' :
      f.fieldType === 'url' ? typeof v === 'string' && /^https?:\/\/\S+$/.test(v) :
      f.fieldType === 'date' ? typeof v === 'string' && !Number.isNaN(Date.parse(v)) :
      f.fieldType === 'select' ? typeof v === 'string' && f.options.includes(v) :
      Array.isArray(v) && v.every((x) => f.options.includes(x as string));
    if (!ok) errors.push(`Valor inválido para ${f.label}`);
  }
  if (errors.length) throw invalid('Metadados inválidos', errors);
}
export { sql };
