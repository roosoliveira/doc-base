/** Worker: processa a fila BullMQ (indexação, alt text, tradução, import/export, PDF, expurgos). */
import { config } from '@docbase/db/env';
config();
const { Worker, Queue } = await import('bullmq');
const { jobs, queue, storage } = await import('@docbase/core');

// PDF via Chromium headless (Playwright)
jobs.setPdfRenderer(async (html) => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' } }));
  } finally { await browser.close(); }
});

await storage.ensureBucket().catch((e) => console.warn('[s3]', e.message));
const connection = queue.redisConnection();
const worker = new Worker(queue.QUEUE_NAME, async (job) => {
  const h = (jobs.handlers as Record<string, (d: unknown) => Promise<unknown>>)[job.name];
  if (!h) throw new Error(`job desconhecido: ${job.name}`);
  return h(job.data);
}, { connection, concurrency: 4 });
worker.on('completed', (j) => console.log(`[ok] ${j.name} ${j.id}`));
worker.on('failed', (j, e) => console.error(`[falhou] ${j?.name} ${j?.id}: ${e.message}`));

// rotinas diárias: Lixeira (30 dias), Empresas com exclusão vencida, retenção da auditoria
const q = new Queue(queue.QUEUE_NAME, { connection });
for (const name of ['purge_trash', 'purge_tenants', 'purge_audit'] as const) {
  await q.upsertJobScheduler(`daily-${name}`, { pattern: '0 3 * * *' }, { name, data: {} });
}
console.log('DocBase worker pronto');
