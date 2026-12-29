import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { schemas, LANGUAGES } from '@docbase/shared';
import { tenants, groups, type TenantContext } from '@docbase/core';
import { TenantGuard, TCtx, exec, parse } from './http.js';

@Controller('api/t/:tenant')
@UseGuards(TenantGuard)
export class TenantController {
  @Get()
  async get(@TCtx() c: TenantContext) {
    const t = await exec(c, (x) => tenants.getTenant(x));
    return { id: t.id, slug: t.slug, name: t.name, theme: t.theme, defaultLanguage: t.defaultLanguage, quotas: await tenants.tenantQuotas(t.id), myRole: c.tenantRole, emergency: !!c.emergency, languages: LANGUAGES, status: t.status, deletionScheduledAt: t.deletionScheduledAt };
  }
  @Patch()
  update(@TCtx() c: TenantContext, @Body() b: unknown) { return exec(c, (x) => tenants.updateTenant(x, parse(schemas.updateTenant, b) as any)); }
  @Post('deletion')
  deletion(@TCtx() c: TenantContext) { return exec(c, (x) => tenants.requestOwnTenantDeletion(x)); }
  @Delete('deletion')
  cancelDeletion(@TCtx() c: TenantContext) { return exec(c, (x) => tenants.cancelOwnTenantDeletion(x)).then(() => ({ ok: true })); }

  // membros
  @Get('members') members(@TCtx() c: TenantContext) { return exec(c, (x) => tenants.listMembers(x)); }
  @Get('invitations') invitations(@TCtx() c: TenantContext) { return exec(c, (x) => tenants.listInvitations(x)); }
  @Post('invitations') invite(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.invite, b); return exec(c, (x) => tenants.invite(x, i.email, i.role)); }
  @Delete('invitations/:id') revokeInvite(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => tenants.revokeInvitation(x, id)).then(() => ({ ok: true })); }
  @Patch('members/:userId') updateMember(@TCtx() c: TenantContext, @Param('userId') u: string, @Body() b: unknown) { const i = parse(schemas.updateMember, b); return exec(c, (x) => tenants.updateMemberRole(x, u, i.role)).then(() => ({ ok: true })); }
  @Delete('members/:userId') removeMember(@TCtx() c: TenantContext, @Param('userId') u: string) { return exec(c, (x) => tenants.removeMember(x, u)).then(() => ({ ok: true })); }

  // grupos
  @Get('groups') groups(@TCtx() c: TenantContext) { return exec(c, (x) => groups.listGroups(x)); }
  @Post('groups') createGroup(@TCtx() c: TenantContext, @Body() b: unknown) { const i = parse(schemas.group, b); return exec(c, (x) => groups.createGroup(x, i)); }
  @Get('groups/:id') group(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => groups.getGroup(x, id)); }
  @Put('groups/:id') updateGroup(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.group, b); return exec(c, (x) => groups.updateGroup(x, id, i)); }
  @Delete('groups/:id') deleteGroup(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => groups.deleteGroup(x, id)).then(() => ({ ok: true })); }
  @Put('groups/:id/members') setMembers(@TCtx() c: TenantContext, @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.groupMembers, b); return exec(c, (x) => groups.setGroupMembers(x, id, i.userIds)); }

  // acesso emergencial (visível ao Owner/Admin)
  @Get('emergency-access') emergency(@TCtx() c: TenantContext) { return exec(c, (x) => tenants.listEmergencyAccess(x)); }
  @Post('emergency-access/:id/revoke') revokeEmergency(@TCtx() c: TenantContext, @Param('id') id: string) { return exec(c, (x) => tenants.revokeEmergencyAccessByOwner(x, id)).then(() => ({ ok: true })); }
  @Get('ping') ping(@Query() _q: unknown) { return { ok: true }; }
}
