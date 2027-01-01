/**
 * Filas (BullMQ). Os handlers ficam em jobs.ts e são executados pelo app worker.
 * Com JOBS_INLINE=1 (testes, plano grátis do Render sem Redis) os handlers rodam no próprio processo.
 */
import { Queue } from 'bullmq';
import { AsyncLocalStorage } from 'node:async_hooks';

/** Jobs enfileirados dentro de uma transação só saem após o COMMIT */
const deferred = new AsyncLocalStorage<(() => Promise<void>)[]>();
export async function withDeferredJobs<T>(fn: () => Promise<T>): Promise<T> {
  const list: (() => Promise<void>)[] = [];
  const r = await deferred.run(list, fn);
  for (const job of list) await job();
  return r;
}

export type JobName =
  | 'index_version' | 'unindex_document' | 'alt_text' | 'import' | 'export_tenant' | 'export_pdf'
  | 'translate' | 'purge_trash' | 'purge_tenants' | 'purge_audit';

export const QUEUE_NAME = 'docbase';
let queue: Queue | null = null;
type Handler = (data: any) => Promise<unknown>;
const inlineHandlers = new Map<JobName, Handler>();

export function redisConnection() {
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  return { host: url.hostname, port: Number(url.port || 6379), password: url.password || undefined, maxRetriesPerRequest: null as null };
}

export function registerInlineHandler(name: JobName, h: Handler) {
  inlineHandlers.set(name, h);
}

export async function enqueue(name: JobName, data: Record<string, unknown>, opts: { delayMs?: number; jobId?: string } = {}) {
  const list = deferred.getStore();
  if (list) { list.push(() => deferred.exit(() => enqueueNow(name, data, opts))); return; }
  return enqueueNow(name, data, opts);
}

async function enqueueNow(name: JobName, data: Record<string, unknown>, opts: { delayMs?: number; jobId?: string }) {
  if (process.env.JOBS_INLINE === '1') {
    const h = inlineHandlers.get(name);
    if (!h) throw new Error(`handler inline não registrado: ${name}`);
    // executa após a transação corrente (fora do contexto da requisição)
    const p = new Promise<void>((resolve) => setImmediate(async () => {
      try { await h(data); } catch (e) { console.error(`[job ${name}]`, e); }
      resolve();
    }));
    pendingInline.add(p);
    p.finally(() => pendingInline.delete(p));
    return;
  }
  queue ??= new Queue(QUEUE_NAME, { connection: redisConnection() });
  await queue.add(name, data, { delay: opts.delayMs, jobId: opts.jobId, removeOnComplete: 1000, removeOnFail: 5000, attempts: 3, backoff: { type: 'exponential', delay: 2000 } });
}

const pendingInline = new Set<Promise<void>>();
/** Testes: aguarda jobs inline terminarem */
export async function drainInlineJobs() {
  while (pendingInline.size) await Promise.all([...pendingInline]);
}

export async function closeQueue() {
  await queue?.close();
  queue = null;
}
