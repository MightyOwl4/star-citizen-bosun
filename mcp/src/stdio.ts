// stdio entry — the same Catalog tools for local MCP clients
// (Claude Code, Claude Desktop). Config via env:
//   BOSUN_SUPABASE_URL      (default: the hosted Bosun project)
//   BOSUN_SUPABASE_ANON_KEY (required; the PUBLIC anon key)
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { envFrom } from './env.ts';
import { makeCatalog, makeServer } from './server.ts';

const env = envFrom(process.env);
const server = makeServer(makeCatalog(env));
await server.connect(new StdioServerTransport());
console.error(`SC Bosun Catalog MCP on stdio (${env.supabaseUrl})`);
