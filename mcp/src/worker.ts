// Cloudflare Workers entry — stateless MCP Streamable HTTP at /mcp.
// A fresh McpServer per request; the Catalog cache lives per isolate.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { StreamableHTTPTransport } from '@hono/mcp';
import { envFrom } from './env.ts';
import { makeCatalog, makeServer } from './server.ts';
import type { Catalog } from './catalog.ts';

type Bindings = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string };

let catalog: Catalog | null = null;

const app = new Hono<{ Bindings: Bindings }>();

app.use('/mcp', cors());

app.get('/', (c) =>
  c.text(
    'SC Bosun Catalog — Star Citizen game-data MCP server.\n' +
      'MCP endpoint (Streamable HTTP): POST /mcp\n' +
      'Add it to Claude as a custom connector, or `claude mcp add --transport http bosun-catalog <this-url>/mcp`.\n' +
      'Web app: https://sc-bosun.space\n',
  ),
);

app.all('/mcp', async (c) => {
  catalog ??= makeCatalog(envFrom(c.env));
  const server = makeServer(catalog);
  const transport = new StreamableHTTPTransport();
  await server.connect(transport);
  return transport.handleRequest(c);
});

export default app;
