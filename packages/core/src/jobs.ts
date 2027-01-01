/**
 * Handlers de jobs (executados pelo apps/worker via BullMQ, ou inline com JOBS_INLINE=1).
 * Rodam fora da requisição: usam o pool de sistema filtrando por tenant, ou um
 * contexto de usuário (importação) para respeitar permissões.
 */
import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import YAML from 'yaml';
import { systemDb, images, versions, jobsTable, documents, tenants, sql } from '@docbase/db';
import { and, eq, isNull } from 'drizzle-orm';
import { markdownToJson, htmlToJson, jsonToHtml } from '@docbase/shared/convert';
import { toMarkdown } from '@docbase/shared/markdown';
import type { PMNode } from '@docbase/shared/editor';
import { indexDocument, unindexDocument } from './indexing.js';
import { suggestAltText, translateMarkdown } from './ai.js';
import { getObject, putObject, deletePrefix, deleteObject, tenantKey } from './storage.js';
import { processImage } from './images.js';
import { enqueue, registerInlineHandler, type JobName } from './queue.js';
import { run } from './context.js';
import { resolveUserContext, checkStorageQuota } from './tenants.js';
import { createDocument } from './documents.js';
import { convertDocx, convertPdf, type SaveImage } from './importConvert.js';
import { auditSystem } from './audit.js';

// ───────── renderizador de PDF plugável (o worker registra o Chromium) ─────────
type PdfRenderer = (html: string) => Promise<Buffer>;
let pdfRenderer: PdfRenderer | null = null;
export const setPdfRenderer = (r: PdfRenderer) => { pdfRenderer = r; };

async function setJob(id: string, patch: Partial<typeof jobsTable.$inferInsert>) {
  await systemDb().update(jobsTable).set(patch).where(eq(jobsTable.id, id));
}

export const handlers: Record<JobName, (d: any) => Promise<unknown>> = {
  async index_version(d: { tenantId: string; documentId: string }) {
    return indexDocument(d.tenantId, d.documentId);
  },
  async unindex_document(d: { tenantId: string; documentId: string }) {
    return unindexDocument(d.tenantId, d.documentId);
  },

  async alt_text(d: { tenantId: string; imageId: string }) {
    const db = systemDb();
    const [img] = await db.select().from(images).where(and(eq(images.id, d.imageId), eq(images.tenantId, d.tenantId)));
    if (!img || img.status !== 'ready') return;
    let title: string | undefined;
    if (img.documentId) title = ((await db.execute(sql`select v.title from document_variants v join documents d on d.id = v.document_id and v.language = d.default_language where d.id = ${img.documentId}`)).rows[0] as any)?.title;
    const buf = await getObject(img.storageKey);
    const alt = await suggestAltText(buf, img.mime, { documentTitle: title, filename: img.altSuggested ?? undefined });
    await db.update(images).set({ altSuggested: alt }).where(eq(images.id, img.id));
    return { alt };
  },

  async translate(d: { tenantId: string; versionId: string; sourceVersionId: string; from: string; to: string }) {
    const db = systemDb();
    const [src] = await db.select().from(versions).where(and(eq(versions.id, d.sourceVersionId), eq(versions.tenantId, d.tenantId)));
    const [dst] = await db.select().from(versions).where(and(eq(versions.id, d.versionId), eq(versions.tenantId, d.tenantId)));
    if (!src || !dst || dst.state !== 'draft') return;
    const { markdown, machine } = await translateMarkdown(src.contentMd, d.from, d.to);
    const json = markdownToJson(markdown);
    await db.update(versions).set({ contentJson: json, contentMd: toMarkdown(json), aiProposed: machine, updatedAt: new Date() }).where(eq(versions.id, dst.id));
    return { machine };
  },

  /** Importação: Markdown, .docx, PDF, HTML e zip (exportações Notion/Confluence). Tudo vira Rascunho. */
  async import(d: { jobId: string; tenantId: string; userId: string; spaceId: string; collectionId?: string | null; typeId: string; files: { key: string; filename: string }[] }) {
    await setJob(d.jobId, { status: 'running' });
    const created: { documentId: string; slug: string; title: string; source: string }[] = [];
    const errors: { file: string; error: string }[] = [];
    try {
      const ctx = await resolveUserContext(d.userId, d.tenantId, { source: 'ui' });
      const entries: { name: string; content: PMNode; title: string }[] = [];
      for (const f of d.files) {
        try {
          const buf = await getObject(f.key);
          entries.push(...await convertFile(d.tenantId, f.filename, buf, (file, error) => errors.push({ file, error })));
        } catch (e) { errors.push({ file: f.filename, error: (e as Error).message }); }
        await deleteObject(f.key).catch(() => {});
      }
      for (const e of entries) {
        try {
          const r = await run(ctx, (c) => createDocument(c, { spaceId: d.spaceId, collectionId: d.collectionId ?? null, typeId: d.typeId, title: e.title, contentJson: e.content }));
          await attachImportedImages(systemDb(), d.tenantId, r.id, e.content);
          created.push({ documentId: r.id, slug: r.slug, title: e.title, source: e.name });
        } catch (err) { errors.push({ file: e.name, error: (err as Error).message }); }
      }
      await setJob(d.jobId, { status: 'done', result: { created, errors }, completedAt: new Date() });
      await auditSystem({ tenantId: d.tenantId, actorType: 'user', actorId: d.userId, action: 'import.completed', resourceType: 'job', resourceId: d.jobId, data: { created: created.length, errors: errors.length } });
    } catch (e) {
      await setJob(d.jobId, { status: 'failed', error: (e as Error).message, result: { created, errors }, completedAt: new Date() });
    }
  },

  /** Exportação completa da Empresa: zip com Markdown (front matter), imagens e metadados JSON */
  async export_tenant(d: { jobId: string; tenantId: string; userId?: string }) {
    await setJob(d.jobId, { status: 'running' });
    try {
      const db = systemDb();
      const zip = new JSZip();
      const q = async (s: ReturnType<typeof sql>) => (await db.execute(s)).rows as any[];
      const [tenant] = await q(sql`select id, slug, name, default_language, theme, created_at from tenants where id = ${d.tenantId}`);
      const spacesRows = await q(sql`select id, slug, name, description, public_site from spaces where tenant_id = ${d.tenantId}`);
      const cols = await q(sql`select id, space_id, name, description from collections where tenant_id = ${d.tenantId}`);
      const types = await q(sql`select t.id, t.key, t.name, t.description, coalesce(json_agg(f.*) filter (where f.id is not null), '[]') as fields from document_types t left join custom_fields f on f.document_type_id = t.id where t.tenant_id = ${d.tenantId} group by t.id`);
      const docs = await q(sql`select d.*, t.key as type_key from documents d join document_types t on t.id = d.type_id where d.tenant_id = ${d.tenantId} and d.status <> 'trashed'`);
      const vers = await q(sql`select v.id, v.document_id, v.language, v.number, v.state, v.title, v.content_md, v.metadata, v.change_note, v.published_at, v.author_id from versions v where v.tenant_id = ${d.tenantId} order by v.number nulls last`);
      const imgs = await q(sql`select id, storage_key, mime, alt_text from images where tenant_id = ${d.tenantId} and status = 'ready'`);
      for (const doc of docs) {
        const space = spacesRows.find((s) => s.id === doc.space_id);
        const col = cols.find((c) => c.id === doc.collection_id);
        for (const v of vers.filter((x) => x.document_id === doc.id && x.state === 'published')) {
          const fm = { id: doc.id, title: v.title, type: doc.type_key, language: v.language, version: v.number, publishedAt: v.published_at, status: doc.status, metadata: v.metadata };
          const path = ['spaces', space?.slug ?? 'espaco', col ? col.name.replace(/[\\/]/g, '-') : null, `${doc.slug}.${v.language}.md`].filter(Boolean).join('/');
          zip.file(path, `---\n${YAML.stringify(fm)}---\n\n${v.content_md.replace(/docbase:\/\/image\/([\w-]+)/g, (_m: string, id: string) => `../../images/${id}`)}`);
        }
      }
      for (const img of imgs) {
        try { zip.file(`images/${img.id}.${img.mime.split('/')[1]}`, await getObject(img.storage_key)); } catch { /* imagem ausente */ }
      }
      zip.file('metadata.json', JSON.stringify({ exportedAt: new Date().toISOString(), tenant, spaces: spacesRows, collections: cols, documentTypes: types, documents: docs, versions: vers.map(({ content_md, ...v }) => v), images: imgs.map(({ storage_key, ...i }) => i) }, null, 2));
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const key = tenantKey(d.tenantId, 'exports', `${tenant.slug}-${new Date().toISOString().slice(0, 10)}-${d.jobId.slice(0, 8)}.zip`);
      await putObject(key, buf, 'application/zip');
      await setJob(d.jobId, { status: 'done', storageKey: key, result: { documents: docs.length, bytes: buf.length }, completedAt: new Date() });
      await auditSystem({ tenantId: d.tenantId, actorType: d.userId ? 'user' : 'system', actorId: d.userId ?? null, action: 'export.completed', resourceType: 'job', resourceId: d.jobId });
    } catch (e) {
      await setJob(d.jobId, { status: 'failed', error: (e as Error).message, completedAt: new Date() });
    }
  },

  /** PDF de um documento (versão publicada ou rascunho, conforme pedido) */
  async export_pdf(d: { jobId: string; tenantId: string; userId: string; documentId: string; versionId: string }) {
    await setJob(d.jobId, { status: 'running' });
    try {
      const db = systemDb();
      const [v] = await db.select().from(versions).where(and(eq(versions.id, d.versionId), eq(versions.tenantId, d.tenantId)));
      const [t] = await db.select().from(tenants).where(eq(tenants.id, d.tenantId));
      const imgRows = (await db.execute(sql`select id, storage_key, mime from images where tenant_id = ${d.tenantId} and document_id = ${d.documentId} and status = 'ready'`)).rows as any[];
      const dataUris = new Map<string, string>();
      for (const i of imgRows) dataUris.set(i.id, `data:${i.mime};base64,${(await getObject(i.storage_key)).toString('base64')}`);
      const body = jsonToHtml(v.contentJson as PMNode, (id) => dataUris.get(id) ?? '');
      const html = pdfHtml(v.title, t.name, v.number, body);
      if (!pdfRenderer) throw new Error('Renderizador de PDF indisponível');
      const pdf = await pdfRenderer(html);
      const key = tenantKey(d.tenantId, 'exports', `${d.documentId}-${d.jobId.slice(0, 8)}.pdf`);
      await putObject(key, pdf, 'application/pdf');
      await setJob(d.jobId, { status: 'done', storageKey: key, result: { bytes: pdf.length }, completedAt: new Date() });
    } catch (e) {
      await setJob(d.jobId, { status: 'failed', error: (e as Error).message, completedAt: new Date() });
    }
  },

  /** Lixeira: expurga após 30 dias, ou documentos específicos (exclusão definitiva) */
  async purge_trash(d: { tenantId?: string; documentIds?: string[] }) {
    const db = systemDb();
    const rows = d.documentIds?.length
      ? (await db.execute(sql`select id, tenant_id from documents where tenant_id = ${d.tenantId} and status = 'trashed' and id = any(${`{${d.documentIds.join(',')}}`}::uuid[])`)).rows as any[]
      : (await db.execute(sql`select id, tenant_id from documents where status = 'trashed' and trashed_at < now() - interval '30 days'`)).rows as any[];
    for (const r of rows) {
      const imgs = (await db.execute(sql`select storage_key from images where document_id = ${r.id}`)).rows as any[];
      for (const i of imgs) await deleteObject(i.storage_key).catch(() => {});
      await db.execute(sql`delete from documents where id = ${r.id} and tenant_id = ${r.tenant_id}`);
      await auditSystem({ tenantId: r.tenant_id, actorType: 'system', action: 'document.purged', resourceType: 'document', resourceId: r.id });
    }
    return { purged: rows.length };
  },

  /** D35: Empresas com exclusão agendada vencida → expurgo total (banco, S3, vetores, auditoria) */
  async purge_tenants(d: { force?: string[] } = {}) {
    const db = systemDb();
    const rows = (await db.execute(d.force?.length
      ? sql`select id, slug from tenants where id = any(${`{${d.force.join(',')}}`}::uuid[]) and status = 'pending_deletion'`
      : sql`select id, slug from tenants where status = 'pending_deletion' and deletion_scheduled_at < now()`)).rows as any[];
    for (const t of rows) {
      await deletePrefix(`${t.id}/`);
      await db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.audit_purge', 'on', true)`);
        await tx.execute(sql`delete from audit_events where tenant_id = ${t.id}`);
        await tx.execute(sql`delete from oauth_codes where tenant_id = ${t.id}`);
        await tx.execute(sql`delete from oauth_tokens where tenant_id = ${t.id}`);
        await tx.execute(sql`delete from tenants where id = ${t.id}`); // cascade: todo o conteúdo e chunks
      });
      await auditSystem({ tenantId: null, actorType: 'system', action: 'tenant.purged', resourceType: 'tenant', resourceId: t.id, data: { slug: t.slug } });
    }
    return { purged: rows.length };
  },

  /** Retenção da auditoria (1 ano por padrão, configurável por Empresa) */
  async purge_audit() {
    const db = systemDb();
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.audit_purge', 'on', true)`);
      await tx.execute(sql`delete from audit_events a using tenants t where a.tenant_id = t.id and a.created_at < now() - make_interval(days => t.audit_retention_days)`);
    });
  },
};

/** Imagens importadas passam a pertencer ao documento; as sem texto alternativo ganham sugestão da IA */
export async function attachImportedImages(db: { execute: ReturnType<typeof systemDb>['execute'] }, tenantId: string, documentId: string, content: PMNode) {
  const ids = collectImageIds(content);
  if (ids.length) await db.execute(sql`update images set document_id = ${documentId} where tenant_id = ${tenantId} and id = any(${`{${ids.join(',')}}`}::uuid[])`);
  for (const imageId of imagesWithoutAlt(content)) await enqueue('alt_text', { tenantId, imageId });
}

/**
 * Preenche o alt text das imagens importadas que não têm (sugestão da IA, com fallback pelo nome).
 * Usado quando o documento vai direto para Revisão, que exige alt text em todas as imagens.
 */
export async function fillMissingAltText(tenantId: string, content: PMNode, documentTitle: string): Promise<PMNode> {
  const missing = [...new Set(imagesWithoutAlt(content))];
  if (!missing.length) return content;
  const db = systemDb();
  const alts = new Map<string, string>();
  await Promise.all(missing.map(async (id) => {
    const [img] = await db.select().from(images).where(and(eq(images.id, id), eq(images.tenantId, tenantId)));
    if (!img) return;
    const alt = await suggestAltText(await getObject(img.storageKey), img.mime, { documentTitle, filename: img.altSuggested ?? undefined });
    await db.update(images).set({ altText: alt, altSuggested: alt }).where(eq(images.id, id));
    alts.set(id, alt);
  }));
  const walk = (n: PMNode): PMNode => ({
    ...n,
    ...(n.type === 'image' && n.attrs?.imageId && !n.attrs.alt?.trim() && alts.has(n.attrs.imageId) ? { attrs: { ...n.attrs, alt: alts.get(n.attrs.imageId) } } : {}),
    ...(n.content ? { content: n.content.map(walk) } : {}),
  });
  return walk(content);
}

function collectImageIds(doc: PMNode): string[] {
  const out: string[] = [];
  const walk = (n: PMNode) => { if (n.type === 'image' && n.attrs?.imageId) out.push(n.attrs.imageId); n.content?.forEach(walk); };
  walk(doc);
  return out;
}

function imagesWithoutAlt(doc: PMNode): string[] {
  const out: string[] = [];
  const walk = (n: PMNode) => { if (n.type === 'image' && n.attrs?.imageId && !n.attrs.alt?.trim()) out.push(n.attrs.imageId); n.content?.forEach(walk); };
  walk(doc);
  return out;
}

const NOTION_HASH = /\s+[0-9a-f]{32}$/i;
/** Hífens só viram espaço em nomes-slug ("tom-de-voz"); em "AT001 - Atender" são parte do título */
function titleFrom(filename: string) {
  const base = filename.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(NOTION_HASH, '').replace(/_+/g, ' ').trim();
  return (/\s/.test(base) ? base : base.replace(/-+/g, ' ')).replace(/\s+/g, ' ').trim() || 'Documento importado';
}

function htmlTitle(html: string) {
  return html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() || undefined;
}

function splitTitle(json: PMNode, fallback: string): { title: string; content: PMNode } {
  const first = json.content?.[0];
  if (first?.type === 'heading' && first.attrs?.level === 1) {
    const title = (first.content ?? []).map((n) => n.text ?? '').join('').trim();
    if (title) return { title, content: { ...json, content: json.content!.slice(1).length ? json.content!.slice(1) : [{ type: 'paragraph' }] } };
  }
  return { title: fallback, content: json };
}

type FileWarn = (file: string, error: string) => void;

/** Converte um arquivo enviado em um ou mais documentos */
export async function convertFile(tenantId: string, filename: string, buf: Buffer, warn: FileWarn): Promise<{ name: string; content: PMNode; title: string }[]> {
  const ext = filename.toLowerCase().split('.').pop();
  const save: SaveImage = (b, suggested) => saveImportedImage(tenantId, b, '', suggested);
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') {
    const { title, content } = splitTitle(markdownToJson(buf.toString('utf8')), titleFrom(filename));
    return [{ name: filename, title, content }];
  }
  if (ext === 'html' || ext === 'htm') {
    const html = buf.toString('utf8');
    const body = await inlineDataImages(tenantId, stripHtmlShell(html), (e) => warn(filename, e));
    const { title, content } = splitTitle(htmlToJson(body), htmlTitle(html) ?? titleFrom(filename));
    return [{ name: filename, title, content }];
  }
  if (ext === 'docx') {
    return [{ name: filename, ...await convertDocx(buf, titleFrom(filename), save, (e) => warn(filename, e)) }];
  }
  if (ext === 'pdf') {
    return [{ name: filename, ...await convertPdf(buf, titleFrom(filename), save, (e) => warn(filename, e)) }];
  }
  if (ext === 'zip') {
    const zip = await JSZip.loadAsync(buf);
    const out: { name: string; content: PMNode; title: string }[] = [];
    const used = new Set<string>();
    const files = Object.values(zip.files).filter((f) => !f.dir && !f.name.startsWith('__MACOSX'));
    for (const f of files) {
      const fext = f.name.toLowerCase().split('.').pop() ?? '';
      // pasta baixada do Google Drive: Google Docs vêm como .docx
      if (fext === 'docx' || fext === 'pdf') {
        try { out.push(...await convertFile(tenantId, f.name, await f.async('nodebuffer'), warn)); }
        catch (e) { warn(f.name, (e as Error).message); }
        continue;
      }
      if (!['md', 'markdown', 'html', 'htm'].includes(fext)) continue;
      const raw = await f.async('string');
      let text = raw;
      const dir = f.name.includes('/') ? f.name.slice(0, f.name.lastIndexOf('/') + 1) : '';
      text = await inlineZipImages(tenantId, zip, dir, text, fext === 'md' || fext === 'markdown', (error) => warn(f.name, error), used);
      if (fext.startsWith('htm')) text = await inlineDataImages(tenantId, text, (error) => warn(f.name, error));
      const json = fext === 'md' || fext === 'markdown' ? markdownToJson(text) : htmlToJson(stripHtmlShell(text));
      const { title, content } = splitTitle(json, (fext.startsWith('htm') && htmlTitle(raw)) || titleFrom(f.name));
      out.push({ name: f.name, title, content });
    }
    // nada some em silêncio: planilhas, imagens soltas, zips internos…
    for (const f of files) {
      const base = f.name.split('/').pop()!;
      if (!/\.(docx|pdf|md|markdown|html?|css|js)$/i.test(base) && !used.has(f.name) && !base.startsWith('.')) warn(f.name, 'Ignorado: formato não importado de dentro do .zip');
    }
    return out;
  }
  throw new Error(`Formato não suportado: .${ext}`);
}

function stripHtmlShell(html: string) {
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  return (body ? body[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
}

/** Grava uma imagem importada (validação, webp, quota); passa a pertencer ao documento quando ele é criado */
async function saveImportedImage(tenantId: string, buf: Buffer, alt: string, suggested: string) {
  const out = await processImage(buf);
  await checkStorageQuota(tenantId, out.buffer.length);
  const id = randomUUID();
  const key = tenantKey(tenantId, 'images', `${id}.${out.ext}`);
  await putObject(key, out.buffer, out.mime);
  await systemDb().insert(images).values({ id, tenantId, storageKey: key, originalMime: out.mime, mime: out.mime, sizeBytes: out.buffer.length, width: out.width, height: out.height, status: 'ready', altText: alt || null, altSuggested: alt || suggested });
  return id;
}

/** Imagens embutidas no HTML (data:image/…;base64) viram Imagens do DocBase */
async function inlineDataImages(tenantId: string, html: string, warn: (error: string) => void) {
  const parts: string[] = [];
  const saved = new Map<string, string>();
  let last = 0;
  for (const m of html.matchAll(/(<img\b[^>]*?\ssrc=)(["'])data:image\/[\w.+-]+;base64,([^"']+)\2/gi)) {
    const label = `imagem ${saved.size + 1}`;
    if (!saved.has(m[3])) {
      try { saved.set(m[3], `docbase://image/${await saveImportedImage(tenantId, Buffer.from(m[3], 'base64'), '', label)}`); }
      catch (e) { warn(`${label} não importada: ${(e as Error).message}`); saved.set(m[3], ''); }
    }
    parts.push(html.slice(last, m.index), `${m[1]}"${saved.get(m[3])}"`);
    last = m.index + m[0].length;
  }
  return parts.join('') + html.slice(last);
}

/** Imagens referenciadas dentro do zip viram Imagens do DocBase */
async function inlineZipImages(tenantId: string, zip: JSZip, dir: string, text: string, markdown: boolean, warn: (error: string) => void, used: Set<string>) {
  const re = markdown ? /!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g : /<img([^>]*?)src="([^"]+)"([^>]*)>/g;
  const matches = [...text.matchAll(re)];
  for (const m of matches) {
    const ref = decodeURIComponent(markdown ? m[2] : m[2]);
    if (/^(https?:|data:|docbase:)/.test(ref)) continue;
    const file = zip.file(dir + ref) ?? zip.file(ref);
    if (!file) continue;
    used.add(file.name);
    try {
      const alt = markdown ? m[1] : (m[0].match(/alt="([^"]*)"/)?.[1] ?? '');
      const id = await saveImportedImage(tenantId, await file.async('nodebuffer'), alt, titleFrom(ref));
      text = text.replace(m[0], markdown ? `![${alt}](docbase://image/${id})` : `<img alt="${alt}" src="docbase://image/${id}">`);
    } catch (e) { warn(`imagem ${ref} não importada: ${(e as Error).message}`); }
  }
  return text;
}

function pdfHtml(title: string, tenantName: string, number: number | null, body: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title><style>
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:#111827;line-height:1.6;max-width:760px;margin:0 auto;padding:24px;font-size:12pt}
  header{border-bottom:1px solid #e5e7eb;margin-bottom:24px;padding-bottom:12px;color:#6b7280;font-size:10pt;display:flex;justify-content:space-between}
  h1.title{font-size:24pt;margin:0 0 8px}h1,h2,h3{line-height:1.25}img{max-width:100%}
  table{border-collapse:collapse;width:100%}td,th{border:1px solid #e5e7eb;padding:6px 8px;text-align:left}
  .callout{border-left:4px solid #6366f1;background:#eef2ff;padding:8px 14px;border-radius:6px;margin:12px 0}
  .callout[data-variant=warning]{border-color:#f59e0b;background:#fffbeb}.callout[data-variant=danger]{border-color:#ef4444;background:#fef2f2}
  .callout[data-variant=success]{border-color:#10b981;background:#ecfdf5}.callout[data-variant=tip]{border-color:#06b6d4;background:#ecfeff}
  code{background:#f3f4f6;padding:1px 4px;border-radius:4px}pre{background:#111827;color:#f9fafb;padding:12px;border-radius:8px;overflow:auto}
  ul[data-type=taskList]{list-style:none;padding-left:0}li[data-checked=true]::before{content:'☑ '}li[data-checked=false]::before{content:'☐ '}
  blockquote{border-left:3px solid #d1d5db;margin-left:0;padding-left:12px;color:#4b5563}</style></head>
  <body><header><span>${tenantName}</span><span>${number ? `Versão v${number}` : 'Rascunho'} · ${new Date().toLocaleDateString('pt-BR')}</span></header>
  <h1 class="title">${title}</h1>${body}</body></html>`;
}

// Registro ao carregar o módulo: com JOBS_INLINE=1, todo processo que enfileira (api, mcp, collab)
// precisa dos handlers, sem depender de uma chamada no main de cada app.
for (const [name, h] of Object.entries(handlers)) registerInlineHandler(name as JobName, h);
export { documents, isNull };
