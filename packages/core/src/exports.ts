/** Pedidos de importação/exportação (D26) — criam um job e o enfileiram */
import { randomUUID } from 'node:crypto';
import { jobsTable, versions } from '@docbase/db';
import { eq, desc } from 'drizzle-orm';
import { notFound, invalid } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin, userId, requireWritable } from './context.js';
import { audit } from './audit.js';
import { enqueue } from './queue.js';
import { presignPut, presignGet, tenantKey } from './storage.js';
import { requireDocRole, requireSpaceRole } from './access.js';
import { variantFor } from './documents.js';

const IMPORT_EXT = ['md', 'markdown', 'txt', 'html', 'htm', 'docx', 'pdf', 'zip'];

/** URL para enviar o arquivo de importação ao S3 */
export async function createImportUpload(c: Ctx, filename: string, contentType: string) {
  requireWritable(c);
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (!IMPORT_EXT.includes(ext)) throw invalid(`Formato não suportado (.${ext})`);
  const key = tenantKey(c.tenantId, 'imports', `${randomUUID()}.${ext}`);
  return { key, uploadUrl: await presignPut(key, contentType || 'application/octet-stream'), headers: { 'content-type': contentType || 'application/octet-stream' } };
}

export async function startImport(c: Ctx, input: { spaceId: string; collectionId?: string | null; typeId: string; files: { key: string; filename: string }[] }) {
  await requireSpaceRole(c, input.spaceId, 2);
  for (const f of input.files) if (!f.key.startsWith(`${c.tenantId}/imports/`)) throw invalid('Arquivo inválido');
  const id = randomUUID();
  await c.tx.insert(jobsTable).values({ id, tenantId: c.tenantId, kind: 'import', input, requestedBy: userId(c) });
  await audit(c, 'import.requested', 'job', id, { files: input.files.map((f) => f.filename) });
  await enqueue('import', { jobId: id, tenantId: c.tenantId, userId: userId(c), ...input });
  return { jobId: id };
}

export async function startTenantExport(c: Ctx) {
  requireAdmin(c);
  const id = randomUUID();
  await c.tx.insert(jobsTable).values({ id, tenantId: c.tenantId, kind: 'export_tenant', requestedBy: userId(c) });
  await audit(c, 'export.requested', 'job', id);
  await enqueue('export_tenant', { jobId: id, tenantId: c.tenantId, userId: userId(c) });
  return { jobId: id };
}

export async function startPdfExport(c: Ctx, documentId: string, opts: { language?: string; draft?: boolean } = {}) {
  const level = await requireDocRole(c, documentId, 1);
  const { variant } = await variantFor(c, documentId, opts.language);
  const versionId = opts.draft && level >= 2 && variant.draftVersionId ? variant.draftVersionId : variant.publishedVersionId;
  if (!versionId) throw invalid('Nada publicado para exportar');
  const id = randomUUID();
  await c.tx.insert(jobsTable).values({ id, tenantId: c.tenantId, kind: 'export_document_pdf', input: { documentId, versionId }, requestedBy: userId(c) });
  await audit(c, 'export.pdf_requested', 'document', documentId, { versionId });
  await enqueue('export_pdf', { jobId: id, tenantId: c.tenantId, userId: userId(c), documentId, versionId });
  return { jobId: id };
}

export async function getJob(c: Ctx, id: string) {
  const [j] = await c.tx.select().from(jobsTable).where(eq(jobsTable.id, id));
  if (!j) throw notFound('Job');
  if (j.requestedBy !== userId(c)) requireAdmin(c);
  const downloadUrl = j.status === 'done' && j.storageKey ? await presignGet(j.storageKey, 600, j.storageKey.split('/').pop()) : null;
  return { id: j.id, kind: j.kind, status: j.status, result: j.result, error: j.error, createdAt: j.createdAt, completedAt: j.completedAt, downloadUrl };
}

export async function listJobs(c: Ctx) {
  requireAdmin(c);
  const rows = await c.tx.select({ id: jobsTable.id, kind: jobsTable.kind, status: jobsTable.status, createdAt: jobsTable.createdAt, completedAt: jobsTable.completedAt, error: jobsTable.error, result: jobsTable.result, storageKey: jobsTable.storageKey }).from(jobsTable).orderBy(desc(jobsTable.createdAt)).limit(50);
  return Promise.all(rows.map(async ({ storageKey, ...j }) => ({ ...j, downloadUrl: j.status === 'done' && storageKey ? await presignGet(storageKey, 600, storageKey.split('/').pop()) : null })));
}
export { versions };
