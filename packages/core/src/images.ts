/**
 * Imagens (D23): upload direto ao S3 por URL pré-assinada → confirmação (validação,
 * conversão para webp, dimensões) → alt text sugerido por IA (job). Servidas por URL
 * assinada curta somente a quem pode ver o documento (RLS em images).
 */
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { images, documents, versions, documentVariants } from '@docbase/db';
import { eq, sql } from 'drizzle-orm';
import { invalid, notFound } from '@docbase/shared';
import type { Ctx } from './context.js';
import { requireAdmin, actingUserId } from './context.js';
import { audit } from './audit.js';
import { requireDocRole } from './access.js';
import { presignPut, presignGet, getObject, putObject, deleteObject, headObject, tenantKey } from './storage.js';
import { checkStorageQuota } from './tenants.js';
import { enqueue } from './queue.js';

export const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export async function createUpload(c: Ctx, input: { documentId?: string | null; filename: string; contentType: string; size: number }) {
  if (!ALLOWED_MIME.includes(input.contentType)) throw invalid('Formato não permitido (use PNG, JPG, WebP ou GIF; SVG não é aceito)');
  if (input.size > MAX_IMAGE_BYTES) throw invalid('Imagem acima de 10 MB');
  if (input.documentId) await requireDocRole(c, input.documentId, 2);
  else requireAdmin(c); // imagens da Empresa (logo, favicon)
  await checkStorageQuota(c.tenantId, input.size);
  const id = randomUUID();
  const key = tenantKey(c.tenantId, 'uploads', id);
  await c.tx.insert(images).values({ id, tenantId: c.tenantId, documentId: input.documentId ?? null, storageKey: key, originalMime: input.contentType, mime: input.contentType, sizeBytes: input.size, uploadedBy: actingUserId(c), altSuggested: input.filename });
  const uploadUrl = await presignPut(key, input.contentType);
  return { id, uploadUrl, method: 'PUT', headers: { 'content-type': input.contentType } };
}

/** Processa o upload: rejeita formatos falsos (ex.: SVG renomeado), converte para webp */
export async function confirmUpload(c: Ctx, id: string) {
  const [img] = await c.tx.select().from(images).where(eq(images.id, id));
  if (!img) throw notFound('Imagem');
  if (img.status === 'ready') return publicImage(img);
  const head = await headObject(img.storageKey);
  if (!head) throw invalid('Upload não encontrado no armazenamento');
  if (head.size > MAX_IMAGE_BYTES) {
    await deleteObject(img.storageKey);
    await c.tx.update(images).set({ status: 'failed' }).where(eq(images.id, id));
    throw invalid('Imagem acima de 10 MB');
  }
  const original = await getObject(img.storageKey);
  const out = await processImage(original);
  const finalKey = tenantKey(c.tenantId, 'images', `${id}.${out.ext}`);
  await putObject(finalKey, out.buffer, out.mime);
  await deleteObject(img.storageKey).catch(() => {});
  await c.tx.update(images).set({ storageKey: finalKey, mime: out.mime, sizeBytes: out.buffer.length, width: out.width, height: out.height, status: 'ready' }).where(eq(images.id, id));
  await audit(c, 'image.uploaded', 'image', id, { documentId: img.documentId, size: out.buffer.length });
  await enqueue('alt_text', { tenantId: c.tenantId, imageId: id });
  const [ready] = await c.tx.select().from(images).where(eq(images.id, id));
  return publicImage(ready);
}

export async function processImage(buf: Buffer) {
  let meta: sharp.Metadata;
  try { meta = await sharp(buf, { animated: true }).metadata(); }
  catch { throw invalid('Arquivo não é uma imagem válida'); }
  if (!meta.format || !['png', 'jpeg', 'webp', 'gif'].includes(meta.format)) throw invalid(`Formato não permitido: ${meta.format ?? 'desconhecido'}`);
  if (meta.format === 'gif' && (meta.pages ?? 1) > 1) {
    return { buffer: buf, mime: 'image/gif', ext: 'gif', width: meta.width ?? null, height: meta.pageHeight ?? meta.height ?? null };
  }
  const pipeline = sharp(buf).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 });
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return { buffer: data, mime: 'image/webp', ext: 'webp', width: info.width, height: info.height };
}

function publicImage(img: typeof images.$inferSelect) {
  return { id: img.id, documentId: img.documentId, mime: img.mime, width: img.width, height: img.height, sizeBytes: img.sizeBytes, altText: img.altText, altSuggested: img.altSuggested, status: img.status };
}

export async function getImage(c: Ctx, id: string) {
  const [img] = await c.tx.select().from(images).where(eq(images.id, id)); // RLS: documento visível
  if (!img || img.status !== 'ready') throw notFound('Imagem');
  return publicImage(img);
}

/** URL assinada curta (5 min) — somente se o sujeito vê o documento */
export async function imageUrl(c: Ctx, id: string, ttl = 300) {
  const [img] = await c.tx.select().from(images).where(eq(images.id, id));
  if (!img || img.status !== 'ready') throw notFound('Imagem');
  return presignGet(img.storageKey, ttl);
}

export async function setAltText(c: Ctx, id: string, altText: string) {
  const [img] = await c.tx.select().from(images).where(eq(images.id, id));
  if (!img) throw notFound('Imagem');
  if (img.documentId) await requireDocRole(c, img.documentId, 2); else requireAdmin(c);
  await c.tx.update(images).set({ altText }).where(eq(images.id, id));
  return getImage(c, id);
}

/** Imagens de um documento (galeria do editor) */
export async function listDocumentImages(c: Ctx, documentId: string) {
  await requireDocRole(c, documentId, 1);
  return (await c.tx.select().from(images).where(eq(images.documentId, documentId))).filter((i) => i.status === 'ready').map(publicImage);
}
export { documents, versions, documentVariants, sql };
