import { config } from '@docbase/db/env';
config();
const { createMcpApp } = await import('./server.js');
const port = Number(process.env.MCP_PORT ?? 3100);
createMcpApp().listen(port, () => console.log(`DocBase MCP em http://localhost:${port}/mcp`));
