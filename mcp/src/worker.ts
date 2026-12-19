// Cloudflare Workers entry — stateless MCP Streamable HTTP at /mcp.
// A fresh McpServer and Catalog per request; the settled catalog
// values live per isolate.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { StreamableHTTPTransport } from '@hono/mcp';
import { envFrom } from './env.ts';
import { MAX_BODY_BYTES } from './guard.ts';
import { makeCatalog, makeLedger, makeServer } from './server.ts';
import { tokenFromHeader } from './ledger.ts';
import { CatalogStore } from './cache.ts';

type Bindings = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string };

// what outlives a request: settled catalog values only (cache.ts)
const store = new CatalogStore();

const app = new Hono<{ Bindings: Bindings }>();

app.use('/mcp', cors());
// A request is read whole before any tool sees it, so its size is
// capped here; the tools cap each argument (guard.ts). Audit
// 2026-12-18, F-34.
app.use(
  '/mcp',
  bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.text('Request too large for the Bosun Catalog MCP endpoint.\n', 413),
  }),
);

app.get('/', (c) =>
  c.text(
    'SC Bosun Catalog — Star Citizen game-data MCP server.\n' +
      'MCP endpoint (Streamable HTTP): POST /mcp\n' +
      'Signed in: send a Bosun connection token (Settings → Connections) as `Authorization: Bearer bsn_…` to add your own ledger.\n' +
      'Add it to Claude as a custom connector, or `claude mcp add --transport http bosun-catalog <this-url>/mcp`.\n' +
      'Web app: https://sc-bosun.space\n',
  ),
);

app.all('/mcp', async (c) => {
  const env = envFrom(c.env);
  const catalog = makeCatalog(env, fetch, store);
  // a Bosun connection token adds the player's own ledger (055); it is
  // used for this request only — never cached, never logged
  const ledger = makeLedger(env, tokenFromHeader(c.req.header('authorization')));
  const server = makeServer(catalog, ledger);
  const transport = new StreamableHTTPTransport();
  await server.connect(transport);
  return transport.handleRequest(c);
});

export default app;
