/** Rate limit por janela de 1 min (D32), sempre ativo no MCP. */
import { systemDb, rateCounters, sql } from '@docbase/db';
import { DomainError } from '@docbase/shared';
import { tenantQuotas } from './tenants.js';

export async function rateLimit(key: string, tenantId: string) {
  const { mcpRequestsPerMinute } = await tenantQuotas(tenantId);
  const window = Math.floor(Date.now() / 60000);
  const r = await systemDb().execute<{ count: number }>(sql`insert into rate_counters (key, "window", count) values (${key}, ${window}, 1)
    on conflict (key, "window") do update set count = least(rate_counters.count + 1, 32000) returning count`);
  if (Math.random() < 0.01) await systemDb().execute(sql`delete from rate_counters where "window" < ${window - 5}`);
  const count = Number(r.rows[0].count);
  if (count > mcpRequestsPerMinute) throw new DomainError('quota_exceeded', `Limite de ${mcpRequestsPerMinute} requisições/min excedido`);
  return { count, limit: mcpRequestsPerMinute };
}
export { rateCounters };
