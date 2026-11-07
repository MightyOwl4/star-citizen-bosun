import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z, type ZodTypeAny } from 'zod';
import { Catalog } from './catalog.ts';
import type { CatalogEnv } from './env.ts';
import { registerTools } from './tools.ts';
import { INSTRUCTIONS, PROMPTS } from './knowhow.ts';

export const SERVER_INFO = {
  name: 'sc-bosun-catalog',
  title: 'SC Bosun Catalog',
  version: '0.0.1',
} as const;

export function makeCatalog(env: CatalogEnv, fetchFn: typeof fetch = fetch): Catalog {
  return new Catalog(env, fetchFn);
}

/** One McpServer per connection/request; the Catalog (and its caches) is shared. */
export function makeServer(catalog: Catalog): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });
  registerTools(server, catalog);
  for (const p of PROMPTS) {
    const shape: Record<string, ZodTypeAny> = {};
    for (const a of p.args) {
      const s = z.string().describe(a.description);
      shape[a.name] = a.required ? s : s.optional();
    }
    server.prompt(p.name, p.description, shape, (args: Record<string, string | undefined>) => ({
      messages: [
        { role: 'user' as const, content: { type: 'text' as const, text: p.build(args) } },
      ],
    }));
  }
  return server;
}
