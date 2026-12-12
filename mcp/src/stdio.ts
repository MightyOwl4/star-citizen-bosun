// stdio entry — the same Catalog tools for local MCP clients
// (Claude Code, Claude Desktop). Config via env:
//   BOSUN_SUPABASE_URL      (default: the hosted Bosun project)
//   BOSUN_SUPABASE_ANON_KEY (required; the PUBLIC anon key)
//   BOSUN_TOKEN             (optional; a connection token from Bosun →
//                            Settings → Connections adds your own ledger)
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { envFrom } from './env.ts';
import { makeCatalog, makeLedger, makeServer } from './server.ts';
import { TOKEN_RE } from './ledger.ts';

const env = envFrom(process.env);
const token = (process.env.BOSUN_TOKEN ?? '').trim();
if (token && !TOKEN_RE.test(token)) {
  console.error('BOSUN_TOKEN is not a Bosun connection token (bsn_ + 64 hex) — ignored');
}
const ledger = makeLedger(env, TOKEN_RE.test(token) ? token : null);
const server = makeServer(makeCatalog(env), ledger);
await server.connect(new StdioServerTransport());
console.error(`SC Bosun Catalog MCP on stdio (${env.supabaseUrl})${ledger ? ' — signed in' : ''}`);
