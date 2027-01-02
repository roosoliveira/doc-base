import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { schemas, LANGUAGES } from '@docbase/shared';
import { documents, versions, comments, collab, exportsSvc, images, type TenantContext } from '@docbase/core';
import { TenantGuard, TCtx, exec, parse, lang, csv } from './http.js';

@Controller('api/t/:tenant')
@UseGuards(TenantGuard)
export class DocumentsController {
  @Get('documents') list(@TCtx() c: TenantContext, @Query() q: any) {
    return exec(c, (x) => documents.listDocuments(x, {
      spaceIds: csv(q.spaceId), collectionId: q.collectionId || undefined, recursive: q.recursive === 'false' ? false : undefined, typeKeys: csv(q.typeKey), tags: csv(q.tag), ownerId: q.ownerId || undefined,
      status: q.status === 'archived' ? 'archived' : 'active', reviewOverdue: q.reviewOverdue === '1', q: q.q || undefined, language: lang(q),
      limit: q.limit ? Math.min(Number(q.limit), 200) : 100, offset: q.offset ? Number(q.offset) : 0,
    }));
  }
  @Post('documents') create(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.createDocument, b); return exec(c, (x) => documents.createDocument(x, i as any)); }
  @Get('documents/find') find(@TCtx() c: TenantContext, @Query('q') q: string) { return exec(c, (x) => documents.quickFind(x, q ?? '', 10)); }
  @Post('documents/resolve-links') resolve(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(z.object({ ids: z.array(z.string().uuid()).max(200) }), b); return exec(c, (x) => documents.resolveDocLinks(x, i.ids)); }
  @Get('documents/by-slug/:slug') bySlug(@TCtx() c: TenantContext, @Param('slug') s: string, @Query() q: any) { return exec(c, (x) => documents.getDocumentBySlug(x, s, lang(q), { recordView: q.view === '1' || q.view === 'true' })); }
  @Get('trash') trash(@TCtx() c: TenantContext) { return exec(c, (x) => documents.listTrash(x)); }
  @Get('documents/:id') get(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => documents.getDocument(x, id, { language: lang(q), recordView: q.view === '1' || q.view === 'true' })); }
  @Patch('documents/:id') update(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.updateDocument, b); return exec(c, (x) => documents.updateDocument(x, id, i)); }
  @Post('documents/:id/archive') archive(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => documents.archiveDocument(x, id, !!b?.archived)).then(() => ({ ok: true })); }
  @Post('documents/:id/trash') toTrash(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => documents.trashDocument(x, id)).then(() => ({ ok: true })); }
  @Post('documents/:id/restore') restore(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => documents.restoreDocument(x, id)).then(() => ({ ok: true })); }
  @Delete('documents/:id') forever(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => documents.deleteForever(x, id)).then(() => ({ ok: true })); }
  @Post('documents/:id/confirm-review') confirmReview(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => documents.confirmReview(x, id)); }
  @Get('documents/:id/backlinks') backlinks(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => documents.backlinks(x, id)); }
  @Get('documents/:id/images') docImages(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => images.listDocumentImages(x, id)); }

  // traduções
  @Post('documents/:id/translations') addTr(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) {
    const i = parse(z.object({ language: z.enum(LANGUAGES.map((l) => l.code) as [string, ...string[]]), aiAssist: z.boolean().default(false) }), b);
    return exec(c, (x) => documents.addTranslation(x, id, i.language, { aiAssist: i.aiAssist }));
  }
  @Delete('documents/:id/translations/:lang') delTr(@TCtx() c: TenantContext, @Param('id') id: string, @Param('lang') l: string) { return exec(c, (x) => documents.deleteTranslation(x, id, l)).then(() => ({ ok: true })); }

  // rascunho
  @Post('documents/:id/draft') startDraft(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.startDraft(x, id, lang(q))).then((v) => ({ ...v, ydoc: undefined })); }
  @Get('documents/:id/draft') getDraft(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.getDraft(x, id, lang(q))); }
  @Put('documents/:id/draft') saveDraft(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any, @Body() b: unknown) { const i = parse(schemas.saveDraft, b); return exec(c, (x) => versions.saveDraft(x, id, lang(q), i)); }
  @Delete('documents/:id/draft') discard(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.discardDraft(x, id, lang(q))).then(() => ({ ok: true })); }
  @Get('documents/:id/collab-token') collabToken(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => collab.issueCollabToken(x, id, lang(q))); }

  // revisão
  @Post('documents/:id/submit') submit(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { const i = parse(schemas.submit, b); return exec(c, (x) => versions.submitForReview(x, id, b?.language, i.changeNote)); }
  @Post('documents/:id/withdraw') withdraw(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => versions.withdrawReview(x, id, b?.language)).then(() => ({ ok: true })); }
  @Get('documents/:id/review') review(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.reviewStatus(x, id, lang(q))); }
  @Post('documents/:id/decide') decide(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { const i = parse(schemas.decide, b); return exec(c, (x) => versions.decide(x, id, b?.language, i.decision, i.comment)); }

  // versões
  @Get('documents/:id/versions') history(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.history(x, id, lang(q))); }
  @Get('documents/:id/diff') diff(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => versions.diffVersions(x, id, String(q.from), String(q.to))); }
  @Get('documents/:id/versions/:vid') version(@TCtx() c: TenantContext, @Param('id') id: string, @Param('vid') vid: string) { return exec(c, (x) => versions.getVersion(x, id, vid)); }
  @Post('documents/:id/versions/:vid/restore') restoreVersion(@TCtx() c: TenantContext, @Param('id') id: string, @Param('vid') vid: string) { return exec(c, (x) => versions.restoreVersion(x, id, vid)); }

  // comentários
  @Get('documents/:id/comments') comments(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => comments.listComments(x, id, { language: lang(q), includeResolved: q.resolved === '1' })); }
  @Post('documents/:id/comments') addComment(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.comment, b); return exec(c, (x) => comments.addComment(x, id, i)); }
  @Post('documents/:id/comments/:cid/resolve') resolveComment(@TCtx() c: TenantContext, @Param('id') id: string, @Param('cid') cid: string, @Body() b: any) { return exec(c, (x) => comments.resolveComment(x, id, cid, b?.resolved !== false)).then(() => ({ ok: true })); }
  @Delete('documents/:id/comments/:cid') delComment(@TCtx() c: TenantContext, @Param('id') id: string, @Param('cid') cid: string) { return exec(c, (x) => comments.deleteComment(x, id, cid)).then(() => ({ ok: true })); }

  // PDF
  @Post('documents/:id/export-pdf') pdf(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => exportsSvc.startPdfExport(x, id, { language: b?.language, draft: !!b?.draft })); }
}
