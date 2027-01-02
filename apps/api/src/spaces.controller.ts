import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { schemas, invalid } from '@docbase/shared';
import { spaces, access, types, type TenantContext } from '@docbase/core';
import { TenantGuard, TCtx, exec, parse, lang } from './http.js';

const resType = (t: string) => { if (!['space', 'collection', 'document'].includes(t)) throw invalid('Tipo de recurso inválido'); return t as 'space' | 'collection' | 'document'; };
const polType = (t: string) => { if (!['space', 'collection'].includes(t)) throw invalid('Tipo de recurso inválido'); return t as 'space' | 'collection'; };

@Controller('api/t/:tenant')
@UseGuards(TenantGuard)
export class SpacesController {
  @Get('spaces') list(@TCtx() c: TenantContext) { return exec(c, (x) => spaces.listSpaces(x)); }
  @Post('spaces') create(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.space, b); return exec(c, (x) => spaces.createSpace(x, i)); }
  @Get('spaces/by-slug/:slug') bySlug(@TCtx() c: TenantContext, @Param('slug') s: string) { return exec(c, (x) => spaces.getSpaceBySlug(x, s)); }
  @Get('spaces/:id') get(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => spaces.getSpace(x, id)); }
  @Patch('spaces/:id') update(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.space.partial().extend({ position: z.number().int().optional() }), b); return exec(c, (x) => spaces.updateSpace(x, id, i)); }
  @Delete('spaces/:id') remove(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => spaces.deleteSpace(x, id)).then(() => ({ ok: true })); }
  @Post('spaces/:id/archive') archive(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => spaces.archiveSpace(x, id, !!b?.archived)).then(() => ({ ok: true })); }
  @Get('spaces/:id/tree') tree(@TCtx() c: TenantContext, @Param('id') id: string, @Query() q: any) { return exec(c, (x) => spaces.spaceTree(x, id, lang(q))); }
  @Get('spaces/:id/collections') cols(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => spaces.listCollections(x, id)); }
  @Post('spaces/:id/collections') createCol(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.collection, b); return exec(c, (x) => spaces.createCollection(x, id, i)); }
  @Patch('collections/:id') updateCol(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.collection.partial().extend({ position: z.number().int().optional() }), b); return exec(c, (x) => spaces.updateCollection(x, id, i)); }
  @Delete('collections/:id') deleteCol(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => spaces.deleteCollection(x, id)).then((r) => ({ ok: true, ...r })); }
  @Put('spaces/:id/public-site') publicSite(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.publicSite, b); return exec(c, (x) => spaces.setPublicSite(x, id, i)); }

  // acesso
  @Get('access/:type/:id') rules(@TCtx() c: TenantContext, @Param('type') t: string, @Param('id') id: string) { return exec(c, (x) => access.getAccessRules(x, resType(t), id)); }
  @Put('access/:type/:id') setRules(@TCtx() c: TenantContext, @Param('type') t: string, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.accessRules, b); return exec(c, (x) => access.setAccessRules(x, resType(t), id, i.rules)); }
  @Get('access/:type/:id/me') me(@TCtx() c: TenantContext, @Param('type') t: string, @Param('id') id: string) { return exec(c, (x) => access.myRoles(x, resType(t), id)); }
  @Get('requestable-spaces') requestable(@TCtx() c: TenantContext) { return exec(c, (x) => access.requestableSpaces(x)); }
  @Post('spaces/:id/access-requests') request(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: any) { return exec(c, (x) => access.requestAccess(x, id, b?.message)); }
  @Get('access-requests') requests(@TCtx() c: TenantContext, @Query() q: any) { return exec(c, (x) => access.listAccessRequests(x, q.status === 'all' ? 'all' : 'pending')); }
  @Post('access-requests/:id/decide') decideReq(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) {
    const i = parse(z.object({ approve: z.boolean(), role: z.enum(['reader', 'editor', 'approver']).default('reader') }), b);
    return exec(c, (x) => access.decideAccessRequest(x, id, i.approve, i.role)).then(() => ({ ok: true }));
  }

  // políticas de aprovação
  @Get('approval-policies/:type/:id') policy(@TCtx() c: TenantContext, @Param('type') t: string, @Param('id') id: string) { return exec(c, (x) => spaces.getApprovalPolicy(x, polType(t), id)); }
  @Put('approval-policies/:type/:id') setPolicy(@TCtx() c: TenantContext, @Param('type') t: string, @Param('id') id: string, @Body() b: any) {
    const steps = b?.steps === null ? null : parse(schemas.approvalPolicy, b).steps;
    return exec(c, (x) => spaces.setApprovalPolicy(x, polType(t), id, steps));
  }

  // tipos e campos
  @Get('document-types') types(@TCtx() c: TenantContext, @Query() q: any) { return exec(c, (x) => types.listDocumentTypes(x, q.archived === '1')); }
  @Post('document-types') createType(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.documentType, b); return exec(c, (x) => types.createDocumentType(x, i)); }
  @Get('document-types/:id') type(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => types.getDocumentType(x, id)); }
  @Patch('document-types/:id') updateType(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) {
    const i = parse(schemas.documentType.omit({ key: true }).partial().extend({ archived: z.boolean().optional() }), b);
    return exec(c, (x) => types.updateDocumentType(x, id, i));
  }
  @Put('document-types/:id/fields') upsertField(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.customField, b); return exec(c, (x) => types.upsertCustomField(x, id, i)); }
  @Delete('document-types/:id/fields/:key') deleteField(@TCtx() c: TenantContext, @Param('id') id: string, @Param('key') k: string) { return exec(c, (x) => types.deleteCustomField(x, id, k)); }
}
