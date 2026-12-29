import { config } from '@docbase/db/env';
config();
const { createApp } = await import('./app.js');
const { storage } = await import('@docbase/core');
await storage.ensureBucket().catch((e) => console.warn('[s3]', e.message));
const app = await createApp();
const port = Number(process.env.API_PORT ?? 3000);
await app.listen(port);
console.log(`DocBase API em http://localhost:${port}`);
