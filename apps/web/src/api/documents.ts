import { api, t } from './client';
import type {
  DocumentFull, Version, HistoryEntry, DiffResult, ReviewStatus, Comment, Backlink, ResolvedLinks, FoundDoc, ListedDoc, DocMetadata,
} from './types';
import type { PMNode } from '@docbase/shared';

export interface CreateDocumentBody {
  spaceId: string; collectionId?: string | null; typeId: string; title: string; language?: string; templateId?: string;
  placeholders?: Record<string, string>; ownerId?: string; reviewIntervalDays?: number | null; metadata?: DocMetadata;
}

export const documentsApi = (tenant: string) => {
  const d = (id: string, p = '') => t(tenant, `/documents/${id}${p}`);
  return {
    list: (q: Record<string, string | number | boolean | undefined> = {}) => api.get<ListedDoc[]>(t(tenant, '/documents'), q),
    create: (body: CreateDocumentBody) => api.post<{ id: string; variantId: string; versionId: string; language: string }>(t(tenant, '/documents'), body),
    get: (id: string, lang?: string, view = false) => api.get<DocumentFull>(d(id), { lang, view }),
    bySlug: (slug: string, lang?: string, view = false) => api.get<DocumentFull>(t(tenant, `/documents/by-slug/${encodeURIComponent(slug)}`), { lang, view }),
    update: (id: string, body: { collectionId?: string | null; typeId?: string; ownerId?: string | null; reviewIntervalDays?: number | null; spaceId?: string }) =>
      api.patch<DocumentFull>(d(id), body),
    archive: (id: string, archived: boolean) => api.post<void>(d(id, '/archive'), { archived }),
    trash: (id: string) => api.post<void>(d(id, '/trash')),
    restore: (id: string) => api.post<void>(d(id, '/restore')),
    deleteForever: (id: string) => api.del<void>(d(id)),
    confirmReview: (id: string) => api.post<{ reviewDueAt: string }>(d(id, '/confirm-review')),
    backlinks: (id: string) => api.get<Backlink[]>(d(id, '/backlinks')),
    resolveLinks: (ids: string[]) => api.post<ResolvedLinks>(t(tenant, '/documents/resolve-links'), { ids }),
    find: (q: string) => api.get<FoundDoc[]>(t(tenant, '/documents/find'), { q }),

    addTranslation: (id: string, language: string, aiAssist: boolean) => api.post<{ variantId: string; versionId: string; language: string }>(d(id, '/translations'), { language, aiAssist }),
    deleteTranslation: (id: string, lang: string) => api.del<void>(d(id, `/translations/${encodeURIComponent(lang)}`)),

    startDraft: (id: string, lang?: string) => api.post<Version>(d(id, '/draft'), {}, { query: { lang } }),
    getDraft: (id: string, lang?: string) => api.get<Version | null>(d(id, '/draft'), { lang }),
    saveDraft: (id: string, lang: string | undefined, body: { title?: string; contentJson?: PMNode; metadata?: DocMetadata }) => api.put<Version>(d(id, '/draft'), body, { query: { lang } }),
    discardDraft: (id: string, lang?: string) => api.del<void>(d(id, '/draft'), { query: { lang } }),

    submit: (id: string, changeNote: string, language?: string) => api.post<ReviewStatus>(d(id, '/submit'), { changeNote, language }),
    withdraw: (id: string, language?: string) => api.post<void>(d(id, '/withdraw'), { language }),
    review: (id: string, lang?: string) => api.get<ReviewStatus>(d(id, '/review'), { lang }),
    decide: (id: string, decision: 'approve' | 'reject', comment?: string, language?: string) =>
      api.post<{ outcome: 'rejected' | 'waiting' | 'next_step' | 'published'; number?: number }>(d(id, '/decide'), { decision, comment, language }),

    versions: (id: string, lang?: string) => api.get<HistoryEntry[]>(d(id, '/versions'), { lang }),
    version: (id: string, vid: string) => api.get<Version>(d(id, `/versions/${vid}`)),
    diff: (id: string, from: string, to: string) => api.get<DiffResult>(d(id, '/diff'), { from, to }),
    restoreVersion: (id: string, vid: string) => api.post<Version>(d(id, `/versions/${vid}/restore`)),

    comments: (id: string, lang?: string, resolved = false) => api.get<Comment[]>(d(id, '/comments'), { lang, resolved }),
    addComment: (id: string, body: { kind: 'inline' | 'general' | 'suggestion'; body: string; anchor?: { quote: string; from?: number; to?: number } | null; parentId?: string; language?: string }) =>
      api.post<{ id: string; kind: string }>(d(id, '/comments'), body),
    resolveComment: (id: string, cid: string, resolved: boolean) => api.post<void>(d(id, `/comments/${cid}/resolve`), { resolved }),
    deleteComment: (id: string, cid: string) => api.del<void>(d(id, `/comments/${cid}`)),

    collabToken: (id: string, lang?: string) => api.get<{ token: string; url?: string; documentName: string; versionId: string }>(d(id, '/collab-token'), { lang }),
    exportPdf: (id: string, language?: string, draft = false) => api.post<{ jobId: string }>(d(id, '/export-pdf'), { language, draft }),
  };
};
export type DocumentsApi = ReturnType<typeof documentsApi>;
