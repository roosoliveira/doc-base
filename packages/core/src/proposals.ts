/**
 * Propostas de IA (D31): via MCP, cria Rascunho marcado "proposto por IA" e o envia
 * direto para Revisão. A IA nunca publica (invariante 9).
 *  - Usuário (OAuth): exige papel de editor; roda com as permissões dele.
 *  - Conta de Serviço: exige capacidade read_propose e leitura no Espaço/Documento;
 *    a escrita roda num contexto elevado *da mesma Empresa* (RLS de isolamento continua ativo).
 */
import { markdownToJson } from '@docbase/shared/convert';
import { forbidden, invalid, conflict, notFound } from '@docbase/shared';
import { versions, documentVariants, documents } from '@docbase/db';
import { eq } from 'drizzle-orm';
import type { Ctx, TenantContext } from './context.js';
import { run } from './context.js';
import { documentRole, spaceRole } from './access.js';
import { createDocument, variantFor } from './documents.js';
import { startDraft, submitForReview } from './versions.js';
import { typeByKey } from './types.js';
import { audit } from './audit.js';

function elevated(c: TenantContext): TenantContext {
  return { ...c, tenantRole: 'admin', subject: { type: 'user', userId: '' } };
}

async function asWriter<T>(c: Ctx, check: () => Promise<void>, fn: (w: Ctx) => Promise<T>): Promise<T> {
  if (c.subject.type === 'user') {
    await check();
    return fn(c);
  }
  if (c.subject.type !== 'service_account' || c.subject.capability !== 'read_propose') throw forbidden('Chave de API sem capacidade de propor alterações');
  await check();
  const sa = c.subject.serviceAccountId;
  // nova transação elevada, mesma Empresa
  return run(elevated(c), async (w) => {
    const r = await fn(w);
    await audit({ ...c, tx: w.tx }, 'ai.proposal_by_service_account', 'service_account', sa, {});
    return r;
  });
}

export async function proposeChange(c: Ctx, input: { documentId: string; markdown: string; title?: string; changeNote: string; language?: string }) {
  const content = markdownToJson(input.markdown);
  return asWriter(c, async () => {
    const r = await documentRole(c, input.documentId);
    if (r < 1) throw notFound('Documento');
    if (c.subject.type === 'user' && r < 2) throw forbidden('Exige papel de editor');
  }, async (w) => {
    const { variant } = await variantFor(w, input.documentId, input.language);
    if (variant.draftVersionId) throw conflict('Já existe um rascunho ativo neste documento; a proposta não pode sobrescrevê-lo');
    const draft = await startDraft(w, input.documentId, variant.language);
    await w.tx.update(versions).set({
      contentJson: content, contentMd: input.markdown, title: input.title ?? draft.title, aiProposed: true,
      proposedByServiceAccountId: c.subject.type === 'service_account' ? c.subject.serviceAccountId : null,
      authorId: c.subject.type === 'user' ? c.subject.userId : null, editorIds: c.subject.type === 'user' ? [c.subject.userId] : [],
    }).where(eq(versions.id, draft.id));
    await submitForReview(w, input.documentId, variant.language, `[Proposta de IA] ${input.changeNote}`);
    await audit(w, 'ai.change_proposed', 'document', input.documentId, { versionId: draft.id });
    return { documentId: input.documentId, versionId: draft.id, state: 'in_review' };
  });
}

export async function proposeDraft(c: Ctx, input: { spaceId: string; collectionId?: string | null; typeKey: string; title: string; markdown: string; changeNote: string; language?: string; metadata?: any }) {
  const content = markdownToJson(input.markdown);
  return asWriter(c, async () => {
    const r = await spaceRole(c, input.spaceId);
    if (r < 1) throw notFound('Espaço');
    if (c.subject.type === 'user' && r < 2) throw forbidden('Exige papel de editor');
  }, async (w) => {
    const type = await typeByKey(w, input.typeKey);
    if (!type) throw invalid(`Tipo de documento desconhecido: ${input.typeKey}`);
    const created = await createDocument(w, {
      spaceId: input.spaceId, collectionId: input.collectionId ?? null, typeId: type.id, title: input.title, language: input.language,
      contentJson: content, metadata: input.metadata, aiProposed: true,
      proposedByServiceAccountId: c.subject.type === 'service_account' ? c.subject.serviceAccountId : null,
    });
    if (c.subject.type === 'service_account') {
      await w.tx.update(versions).set({ authorId: null, editorIds: [] }).where(eq(versions.id, created.versionId));
      await w.tx.update(documents).set({ createdBy: null, ownerId: null }).where(eq(documents.id, created.id));
    }
    await w.tx.update(versions).set({ contentMd: input.markdown }).where(eq(versions.id, created.versionId));
    await submitForReview(w, created.id, created.language, `[Proposta de IA] ${input.changeNote}`);
    await audit(w, 'ai.draft_proposed', 'document', created.id, { versionId: created.versionId });
    return { documentId: created.id, versionId: created.versionId, state: 'in_review' };
  });
}
export { documentVariants };
