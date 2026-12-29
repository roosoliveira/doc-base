import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { schemas } from '@docbase/shared';
import { images, templates, search, pending, analytics, serviceAccounts, exportsSvc, comments, type TenantContext } from '@docbase/core';
import { TenantGuard, TCtx, exec, parse } from './http.js';

@Controller('api/t/:tenant')
@UseGuards(TenantGuard)
export class MiscController {
  // imagens
  @Post('images/uploads') upload(@TCtx() c: TenantContext, @Body() b: unknown) {
    const i = parse(z.object({ documentId: z.string().uuid().nullable().optional(), filename: z.string().min(1).max(255), contentType: z.string(), size: z.number().int().positive() }), b);
    return exec(c, (x) => images.createUpload(x, i));
  }
  @Post('images/:id/confirm') confirm(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => images.confirmUpload(x, id)); }
  @Get('images/:id') image(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => images.getImage(x, id)); }
  @Get('images/:id/raw') async raw(@TCtx() c: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const url = await exec(c, (x) => images.imageUrl(x, id));
    res.setHeader('Cache-Control', 'private, max-age=240');
    res.redirect(302, url);
  }
  @Patch('images/:id') alt(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(z.object({ altText: z.string().min(1).max(500) }), b); return exec(c, (x) => images.setAltText(x, id, i.altText)); }

  // templates
  @Get('templates') templates(@TCtx() c: TenantContext, @Query() q: any) { return exec(c, (x) => templates.listTemplates(x, { spaceId: q.spaceId || undefined, includeArchived: q.archived === '1' })); }
  @Post('templates') createTpl(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.template, b); return exec(c, (x) => templates.createTemplate(x, i)); }
  @Get('templates/:id') tpl(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => templates.getTemplate(x, id)); }
  @Put('templates/:id') updateTpl(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.template, b); return exec(c, (x) => templates.updateTemplate(x, id, i)); }
  @Post('templates/:id/archive') archiveTpl(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => templates.archiveTemplate(x, id, b?.archived !== false)).then(() => ({ ok: true })); }

  // busca, pendências, analytics, auditoria
  @Post('search') search(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.search, b); return exec({ ...c, source: 'ui' }, (x) => search.search(x, i)); }
  @Get('pending') pending(@TCtx() c: TenantContext) { return exec(c, (x) => pending.myPending(x)); }
  @Post('mentions/seen') seen(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(z.object({ commentIds: z.array(z.string().uuid()) }), b); return exec(c, (x) => comments.markMentionsSeen(x, i.commentIds)).then(() => ({ ok: true })); }
  @Get('analytics') analytics(@TCtx() c: TenantContext, @Query('days') d?: string) { return exec(c, (x) => analytics.analytics(x, Math.min(Number(d) || 30, 365))); }
  @Get('audit') audit(@TCtx() c: TenantContext, @Query() q: any) {
    return exec(c, (x) => analytics.listAudit(x, { action: q.action || undefined, actorId: q.actorId || undefined, resourceId: q.resourceId || undefined, from: q.from || undefined, to: q.to || undefined, before: q.before ? Number(q.before) : undefined, limit: q.limit ? Number(q.limit) : 100 }));
  }
  @Get('audit/export') async auditExport(@TCtx() c: TenantContext, @Query() q: any, @Res() res: Response) {
    const format = q.format === 'json' ? 'json' : 'csv';
    const body = await exec(c, (x) => analytics.exportAudit(x, { action: q.action || undefined, actorId: q.actorId || undefined, resourceId: q.resourceId || undefined, from: q.from || undefined, to: q.to || undefined }, format));
    res.setHeader('Content-Type', format === 'json' ? 'application/json' : 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="auditoria-${c.tenantSlug}-${new Date().toISOString().slice(0, 10)}.${format}"`);
    res.send(body);
  }

  // contas de serviço
  @Get('service-accounts') sas(@TCtx() c: TenantContext) { return exec(c, (x) => serviceAccounts.listServiceAccounts(x)); }
  @Post('service-accounts') createSa(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.serviceAccount, b); return exec(c, (x) => serviceAccounts.createServiceAccount(x, i)); }
  @Patch('service-accounts/:id') updateSa(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.serviceAccount.partial(), b); return exec(c, (x) => serviceAccounts.updateServiceAccount(x, id, i)); }
  @Post('service-accounts/:id/disable') disableSa(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => serviceAccounts.setServiceAccountDisabled(x, id, b?.disabled !== false)).then(() => ({ ok: true })); }
  @Delete('service-accounts/:id') deleteSa(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => serviceAccounts.deleteServiceAccount(x, id)).then(() => ({ ok: true })); }
  @Post('service-accounts/:id/keys') createKey(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.apiKey, b); return exec(c, (x) => serviceAccounts.createApiKey(x, id, i)); }
  @Post('api-keys/:id/revoke') revokeKey(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => serviceAccounts.revokeApiKey(x, id)).then(() => ({ ok: true })); }
  @Post('api-keys/:id/rotate') rotateKey(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => serviceAccounts.rotateApiKey(x, id)); }

  // importação / exportação
  @Post('imports/uploads') importUpload(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(z.object({ filename: z.string().min(1), contentType: z.string().default('application/octet-stream') }), b); return exec(c, (x) => exportsSvc.createImportUpload(x, i.filename, i.contentType)); }
  @Post('imports') startImport(@TCtx() c: TenantContext, @Body() b: unknown) {
    const i = parse(z.object({ spaceId: z.string().uuid(), collectionId: z.string().uuid().nullable().optional(), typeId: z.string().uuid(), files: z.array(z.object({ key: z.string(), filename: z.string() })).min(1).max(50) }), b);
    return exec(c, (x) => exportsSvc.startImport(x, i));
  }
  @Post('exports/tenant') exportTenant(@TCtx() c: TenantContext) { return exec(c, (x) => exportsSvc.startTenantExport(x)); }
  @Get('jobs') jobs(@TCtx() c: TenantContext) { return exec(c, (x) => exportsSvc.listJobs(x)); }
  @Get('jobs/:id') job(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => exportsSvc.getJob(x, id)); }
}
