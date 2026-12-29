import { createParamDecorator, type ExecutionContext, Injectable, type CanActivate, Catch, type ExceptionFilter, type ArgumentsHost, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { DomainError } from '@docbase/shared';
import { tenants, run, type TenantContext, type Ctx } from '@docbase/core';

export interface AuthedRequest extends Request {
  user?: { id: string; name: string; email: string; isSuperAdmin?: boolean };
  tenantCtx?: TenantContext;
}

const STATUS: Record<string, number> = { not_found: 404, forbidden: 403, invalid: 400, conflict: 409, quota_exceeded: 429, unauthorized: 401 };

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(err: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err instanceof DomainError) {
      res.status(STATUS[err.code] ?? 400).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    if (err instanceof HttpException) {
      const status = err.getStatus();
      res.status(status).json({ error: { code: status === 404 ? 'not_found' : status === 401 ? 'unauthorized' : 'invalid', message: err.message } });
      return;
    }
    console.error('[api]', err);
    res.status(500).json({ error: { code: 'internal', message: 'Erro interno' } });
  }
}

/** Exige sessão (Better Auth) */
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.user) throw new DomainError('unauthorized', 'Faça login para continuar');
    return true;
  }
}

/** Resolve o contexto da Empresa a partir de :tenant (slug) — membro ou Acesso Emergencial */
@Injectable()
export class TenantGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.user) throw new DomainError('unauthorized', 'Faça login para continuar');
    req.tenantCtx = await tenants.resolveUserContext(req.user.id, String(req.params.tenant), { ip: req.ip, source: 'ui' });
    if (req.tenantCtx.pendingDeletion) {
      // carência de exclusão: só ver a Empresa e cancelar
      const path = req.path.replace(/\/+$/, '');
      const base = `/api/t/${req.params.tenant}`;
      const allowed = (req.method === 'GET' && (path === base || path.startsWith(`${base}/jobs/`))) || (req.method === 'DELETE' && path === `${base}/deletion`);
      if (!allowed) throw new DomainError('forbidden', 'Empresa agendada para exclusão. O Owner pode baixar a exportação ou cancelar em Admin → Zona de perigo.');
    }
    return true;
  }
}

@Injectable()
export class SuperAdminGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.user) throw new DomainError('unauthorized', 'Faça login para continuar');
    await tenants.assertSuperAdmin(req.user.id);
    return true;
  }
}

export const TCtx = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().tenantCtx!);
export const User = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user!);

export function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new DomainError('invalid', 'Dados inválidos', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

/** Executa um serviço de domínio numa transação com RLS */
export const exec = <T>(c: TenantContext, fn: (x: Ctx) => Promise<T>) => run(c, fn);

export const lang = (q: Record<string, any>) => (q.lang ? String(q.lang) : undefined);
export const csv = (v: unknown) => (v === undefined || v === '' ? undefined : String(v).split(',').filter(Boolean));
