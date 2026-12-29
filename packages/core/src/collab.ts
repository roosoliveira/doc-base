/**
 * Colaboração em tempo real (D18): tokens assinados para o Hocuspocus e persistência
 * do estado Yjs no Rascunho ativo. O Hocuspocus revalida permissões ao conectar.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { systemDb, versions, sql } from '@docbase/db';
import { and, eq } from 'drizzle-orm';
import { toMarkdown } from '@docbase/shared/markdown';
import type { PMNode } from '@docbase/shared/editor';
import { DomainError, invalid } from '@docbase/shared';
import type { Ctx } from './context.js';
import { userId, run } from './context.js';
import { requireDocRole } from './access.js';
import { variantFor } from './documents.js';
import { resolveUserContext } from './tenants.js';

const secret = () => process.env.COLLAB_SECRET ?? process.env.BETTER_AUTH_SECRET ?? 'dev-secret';
export interface CollabClaims { t: string; u: string; d: string; v: string; exp: number }

function sign(payload: string) { return createHmac('sha256', secret()).update(payload).digest('base64url'); }

export async function issueCollabToken(c: Ctx, documentId: string, language?: string) {
  await requireDocRole(c, documentId, 2);
  const { variant } = await variantFor(c, documentId, language);
  if (!variant.draftVersionId) throw invalid('Sem rascunho ativo');
  const [v] = await c.tx.select({ state: versions.state }).from(versions).where(eq(versions.id, variant.draftVersionId));
  if (v.state !== 'draft') throw invalid('Rascunho em revisão é somente leitura');
  const claims: CollabClaims = { t: c.tenantId, u: userId(c), d: documentId, v: variant.draftVersionId, exp: Date.now() + 12 * 3600e3 };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, documentName: `${c.tenantId}:${variant.draftVersionId}`, versionId: variant.draftVersionId, url: '/collab' };
}

/** Valida o token E as permissões atuais (papel ≥ editor, rascunho ainda em edição) */
export async function verifyCollabToken(token: string, documentName: string) {
  const [payload, sig] = token.split('.');
  const expected = sign(payload ?? '');
  if (!sig || sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw new DomainError('unauthorized', 'Token inválido');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as CollabClaims;
  if (claims.exp < Date.now()) throw new DomainError('unauthorized', 'Token expirado');
  if (documentName !== `${claims.t}:${claims.v}`) throw new DomainError('unauthorized', 'Documento não confere');
  const ctx = await resolveUserContext(claims.u, claims.t);
  await run(ctx, async (c) => {
    await requireDocRole(c, claims.d, 2);
    const [v] = await c.tx.select({ state: versions.state }).from(versions).where(eq(versions.id, claims.v));
    if (!v || v.state !== 'draft') throw new DomainError('forbidden', 'Rascunho não está em edição');
  });
  return { ...claims, name: (ctx.subject as any).name as string };
}

export async function loadDraftState(tenantId: string, versionId: string) {
  const [v] = await systemDb().select({ ydoc: versions.ydoc, contentJson: versions.contentJson, state: versions.state })
    .from(versions).where(and(eq(versions.id, versionId), eq(versions.tenantId, tenantId)));
  return v ?? null;
}

/** Persiste estado Yjs + JSON + Markdown derivado; acumula editores (para a regra de autoaprovação) */
export async function storeDraftState(tenantId: string, versionId: string, ydoc: Buffer, json: PMNode, editors: string[]) {
  await systemDb().execute(sql`update versions set ydoc = ${ydoc}, content_json = ${JSON.stringify(json)}::jsonb, content_md = ${toMarkdown(json)},
      editor_ids = (select array(select distinct unnest(editor_ids || ${`{${editors.join(',')}}`}::text[]))), updated_at = now()
    where id = ${versionId} and tenant_id = ${tenantId} and state = 'draft'`);
}
