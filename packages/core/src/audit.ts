import { auditEvents, systemDb } from '@docbase/db';
import type { Ctx, TenantContext } from './context.js';
import { subjectId } from './context.js';

/** Registra um Evento de Auditoria (imutável) na transação corrente. */
export async function audit(c: Ctx, action: string, resourceType: string | null, resourceId: string | null, data: Record<string, unknown> = {}) {
  await c.tx.insert(auditEvents).values({
    tenantId: c.tenantId,
    actorType: actorType(c),
    actorId: subjectId(c.subject) || null,
    action,
    resourceType,
    resourceId,
    data: c.emergency ? { ...data, emergency: true } : data,
    ip: c.ip ?? null,
  });
}

function actorType(c: TenantContext) {
  if (c.emergency) return 'super_admin' as const;
  if (c.subject.type === 'user' && !c.subject.userId) return 'system' as const;
  return c.subject.type === 'user' ? 'user' as const : c.subject.type === 'service_account' ? 'service_account' as const : 'anonymous' as const;
}

/** Evento fora de transação de Empresa (plataforma, auth, OAuth). */
export async function auditSystem(e: {
  tenantId?: string | null; actorType: 'user' | 'service_account' | 'system' | 'super_admin' | 'anonymous';
  actorId?: string | null; action: string; resourceType?: string | null; resourceId?: string | null; data?: Record<string, unknown>; ip?: string | null;
}) {
  await systemDb().insert(auditEvents).values({
    tenantId: e.tenantId ?? null, actorType: e.actorType, actorId: e.actorId ?? null, action: e.action,
    resourceType: e.resourceType ?? null, resourceId: e.resourceId ?? null, data: e.data ?? {}, ip: e.ip ?? null,
  });
}
