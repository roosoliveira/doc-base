import { tenantApi, type Job } from '@/api';
import { sleep } from '@/lib/utils';

/** Faz polling de um job até `done`/`failed` (exportação de PDF, importação etc.) */
export async function waitForJob(tenant: string, jobId: string, opts: { intervalMs?: number; timeoutMs?: number; onTick?: (j: Job) => void } = {}): Promise<Job> {
  const start = Date.now();
  const interval = opts.intervalMs ?? 1500;
  for (;;) {
    const j = await tenantApi(tenant).job(jobId);
    opts.onTick?.(j);
    if (j.status === 'done' || j.status === 'completed') return j;
    if (j.status === 'failed') throw new Error(j.error ?? 'O processamento falhou');
    if (Date.now() - start > (opts.timeoutMs ?? 120_000)) throw new Error('Tempo esgotado aguardando o processamento');
    await sleep(interval);
  }
}
