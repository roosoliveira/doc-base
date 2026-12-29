import { withTenant, systemDb, type TenantTx, type DbContext, type TenantRole } from '@docbase/db';
import { forbidden } from '@docbase/shared';
import { withDeferredJobs } from './queue.js';

export type Subject =
  | { type: 'user'; userId: string; name?: string; isSuperAdmin?: boolean }
  | { type: 'service_account'; serviceAccountId: string; apiKeyId: string; capability: 'read' | 'read_propose'; spaceIds: string[] }
  | { type: 'public' };

export interface TenantContext {
  tenantId: string;
  tenantSlug?: string;
  tenantRole: TenantRole;
  subject: Subject;
  /** Super-admin em Acesso Emergencial: leitura como admin, sem escrita */
  emergency?: boolean;
  /** Empresa em carência de exclusão: só o Owner entra, e só para ver o status e cancelar */
  pendingDeletion?: boolean;
  ip?: string | null;
  source?: 'ui' | 'mcp' | 'api' | 'public';
}

/** Contexto de execução de um serviço de domínio: contexto + transação com RLS. */
export interface Ctx extends TenantContext {
  tx: TenantTx;
}

export function subjectId(s: Subject): string | null {
  return s.type === 'user' ? s.userId : s.type === 'service_account' ? s.serviceAccountId : null;
}

export function userId(c: TenantContext): string {
  if (c.subject.type !== 'user') throw forbidden('Ação exige um usuário');
  return c.subject.userId;
}

export function toDbContext(c: TenantContext): DbContext {
  return {
    tenantId: c.tenantId,
    subjectType: c.subject.type,
    subjectId: subjectId(c.subject),
    tenantRole: c.tenantRole,
    scopeSpaces: c.subject.type === 'service_account' ? c.subject.spaceIds : [],
  };
}

/** Executa um serviço dentro de uma transação com RLS configurado para o contexto. */
export function run<T>(c: TenantContext, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  return withDeferredJobs(() => withTenant(toDbContext(c), (tx) => fn({ ...c, tx })));
}

export const isAdmin = (c: TenantContext) => c.subject.type === 'user' && (c.tenantRole === 'owner' || c.tenantRole === 'admin');

export function requireAdmin(c: TenantContext) {
  if (!isAdmin(c)) throw forbidden('Apenas Owner/Admin da Empresa');
  requireWritable(c);
}
export function requireOwner(c: TenantContext) {
  if (c.subject.type !== 'user' || c.tenantRole !== 'owner') throw forbidden('Apenas o Owner da Empresa');
  requireWritable(c);
}
/** Acesso Emergencial é somente leitura */
export function requireWritable(c: TenantContext) {
  if (c.emergency) throw forbidden('Acesso Emergencial é somente leitura');
}

export { systemDb };

/** Usuário humano por trás da ação, ou null (conta de serviço, contexto elevado de sistema) */
export function actingUserId(c: TenantContext): string | null {
  return c.subject.type === 'user' && c.subject.userId ? c.subject.userId : null;
}
