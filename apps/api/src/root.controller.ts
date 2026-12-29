import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards, Req, Res, HttpCode } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { schemas, DomainError } from '@docbase/shared';
import { systemDb, users } from '@docbase/db';
import { eq } from 'drizzle-orm';
import { tenants, oauth, publicSite, templates, audit as auditSvc } from '@docbase/core';
import { AuthGuard, SuperAdminGuard, User, parse, type AuthedRequest } from './http.js';

@Controller()
export class HealthController {
  @Get('api/health') health() { return { ok: true, service: 'docbase-api' }; }
}

@Controller('api')
export class MeController {
  @Get('me') @UseGuards(AuthGuard)
  async me(@User() u: AuthedRequest['user']) {
    const [row] = await systemDb().select({ id: users.id, name: users.name, email: users.email, image: users.image, isSuperAdmin: users.isSuperAdmin, locale: users.locale }).from(users).where(eq(users.id, u!.id));
    return { user: row, tenants: await tenants.listMyTenants(u!.id) };
  }
  @Patch('me') @UseGuards(AuthGuard)
  async updateMe(@User() u: AuthedRequest['user'], @Body() b: unknown) {
    const i = parse(z.object({ name: z.string().min(1).max(120).optional(), locale: z.enum(['pt-BR', 'en', 'es']).optional() }), b);
    await systemDb().update(users).set({ ...i, updatedAt: new Date() }).where(eq(users.id, u!.id));
    return this.me(u);
  }
  @Get('me/mcp-connections') @UseGuards(AuthGuard)
  connections(@User() u: AuthedRequest['user']) { return oauth.listMyConnections(u!.id); }
  @Delete('me/mcp-connections/:id') @UseGuards(AuthGuard)
  revoke(@User() u: AuthedRequest['user'], @Param('id') id: string) { return oauth.revokeConnection(u!.id, id).then(() => ({ ok: true })); }

  @Get('invitations/:token') peek(@Param('token') t: string) { return tenants.peekInvitation(t); }
  @Post('invitations/:token/accept') @UseGuards(AuthGuard)
  accept(@User() u: AuthedRequest['user'], @Param('token') t: string) { return tenants.acceptInvitation(u!.id, t); }
}

@Controller('api/platform')
@UseGuards(SuperAdminGuard)
export class PlatformController {
  @Get('tenants') list() { return tenants.systemListTenants(); }
  @Post('tenants') create(@User() u: AuthedRequest['user'], @Body() b: unknown) { return tenants.systemCreateTenant(u!.id, parse(schemas.createTenant, b)); }
  @Post('tenants/:id/status') status(@User() u: AuthedRequest['user'], @Param('id') id: string, @Body() b: unknown) {
    const i = parse(z.object({ status: z.enum(['active', 'suspended']) }), b);
    return tenants.systemSetTenantStatus(u!.id, id, i.status).then(() => ({ ok: true }));
  }
  @Put('tenants/:id/quotas') quotas(@User() u: AuthedRequest['user'], @Param('id') id: string, @Body() b: unknown) { return tenants.systemSetQuotas(u!.id, id, parse(schemas.quotas, b) as any).then(() => ({ ok: true })); }
  @Post('tenants/:id/deletion') del(@User() u: AuthedRequest['user'], @Param('id') id: string) { return tenants.scheduleTenantDeletion({ type: 'super_admin', id: u!.id }, id); }
  @Delete('tenants/:id/deletion') cancelDel(@User() u: AuthedRequest['user'], @Param('id') id: string) { return tenants.cancelTenantDeletion(u!.id, id).then(() => ({ ok: true })); }
  @Post('tenants/:id/emergency-access') emergency(@User() u: AuthedRequest['user'], @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.emergencyAccess, b); return tenants.requestEmergencyAccess(u!.id, id, i.reason, i.hours); }
  @Get('emergency-access') listEmergency(@User() u: AuthedRequest['user']) { return tenants.systemListEmergencyAccess(u!.id); }
  @Post('emergency-access/:id/revoke') revokeEmergency(@User() u: AuthedRequest['user'], @Param('id') id: string) { return tenants.revokeEmergencyAccessSystem(u!.id, id).then(() => ({ ok: true })); }
  @Get('audit') audit(@Query() q: any) {
    return tenants.systemAuditEvents({ tenantId: q.tenantId || null, action: q.action || undefined, before: q.before ? Number(q.before) : undefined, limit: q.limit ? Number(q.limit) : 100 });
  }
  @Get('templates') templates(@Query('archived') a?: string) { return templates.systemListPlatformTemplates({ includeArchived: a === '1' || a === 'true' }); }
  @Post('templates/:id/archive') archiveTpl(@User() u: AuthedRequest['user'], @Param('id') id: string, @Body() b: any) {
    return templates.systemArchivePlatformTemplate(id, b?.archived !== false, u!.id).then(() => ({ ok: true }));
  }
  @Post('templates') createTpl(@User() u: AuthedRequest['user'], @Body() b: unknown) { const i = parse(schemas.template, b); return templates.systemUpsertPlatformTemplate(i, u!.id).then((id) => ({ id })); }
  @Put('templates/:id') updateTpl(@User() u: AuthedRequest['user'], @Param('id') id: string, @Body() b: unknown) { const i = parse(schemas.template, b); return templates.systemUpsertPlatformTemplate({ ...i, id }, u!.id).then((x) => ({ id: x })); }
}

/** OAuth 2.1 do MCP (servidor de autorização) */
@Controller()
export class OAuthController {
  @Get('.well-known/oauth-authorization-server')
  meta() { return oauth.authorizationServerMetadata(process.env.API_PUBLIC_URL ?? process.env.API_URL!); }

  @Post('oauth/register') @HttpCode(201)
  register(@Body() b: any) { return oauth.registerClient(b ?? {}); }

  @Post('oauth/token') @HttpCode(200)
  async token(@Body() b: any, @Res() res: Response) {
    try { res.json(await oauth.exchangeToken(b ?? {})); }
    catch (e: any) { res.status(400).json({ error: e.oauthError ?? 'invalid_request', error_description: e.message }); }
  }

  @Post('oauth/revoke') @HttpCode(200)
  async revoke(@Body() b: any) { if (b?.token) await oauth.revokeToken(b.token); return {}; }

  @Get('api/oauth/authorize-info') @UseGuards(AuthGuard)
  async info(@User() u: AuthedRequest['user'], @Query() q: any) {
    const v = await oauth.validateAuthorizeRequest(q);
    return { ...v, tenants: (await tenants.listMyTenants(u!.id)).map((t) => ({ id: t.id, name: t.name, slug: t.slug, role: t.role })) };
  }
  @Post('api/oauth/authorize') @UseGuards(AuthGuard)
  authorize(@User() u: AuthedRequest['user'], @Body() b: any) {
    if (!b?.tenant_id) throw new DomainError('invalid', 'Escolha uma Empresa');
    return oauth.approveAuthorization(u!.id, b);
  }
  @Post('api/oauth/deny') @UseGuards(AuthGuard)
  async deny(@Body() b: any) {
    await oauth.validateAuthorizeRequest({ ...b, response_type: 'code' });
    const url = new URL(b.redirect_uri);
    url.searchParams.set('error', 'access_denied');
    if (b.state) url.searchParams.set('state', b.state);
    return { redirectTo: url.toString() };
  }
}

/** Site Público: sem autenticação, somente publicado */
@Controller('api/public')
export class PublicController {
  @Get('sites/:slug') home(@Param('slug') s: string) { return publicSite.siteHome({ slug: s }); }
  @Get('sites/:slug/docs/:doc') doc(@Param('slug') s: string, @Param('doc') d: string, @Query('lang') l?: string) { return publicSite.siteDocument({ slug: s }, d, l); }
  @Get('sites/:slug/search') search(@Param('slug') s: string, @Query('q') q: string) { return publicSite.siteSearch({ slug: s }, q ?? ''); }
  @Get('sites/:slug/images/:id') async img(@Param('slug') s: string, @Param('id') id: string, @Res() res: Response) { res.redirect(302, await publicSite.siteImageUrl({ slug: s }, id)); }
  @Get('domains/:domain') dhome(@Param('domain') d: string) { return publicSite.siteHome({ domain: d }); }
  @Get('domains/:domain/docs/:doc') ddoc(@Param('domain') dm: string, @Param('doc') d: string, @Query('lang') l?: string) { return publicSite.siteDocument({ domain: dm }, d, l); }
  @Get('domains/:domain/search') dsearch(@Param('domain') d: string, @Query('q') q: string) { return publicSite.siteSearch({ domain: d }, q ?? ''); }
  @Get('domains/:domain/images/:id') async dimg(@Param('domain') d: string, @Param('id') id: string, @Res() res: Response) { res.redirect(302, await publicSite.siteImageUrl({ domain: d }, id)); }
}
export { Req, auditSvc };
