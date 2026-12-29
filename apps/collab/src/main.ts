import { config } from '@docbase/db/env';
config();
const { createCollabServer } = await import('./server.js');
const port = Number(process.env.COLLAB_PORT ?? 3200);
const server = createCollabServer(port);
await server.listen();
console.log(`DocBase collab (Hocuspocus) em ws://localhost:${port}`);
