import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { Catalog } from './catalog.ts';
import type { CatalogEnv } from './env.ts';
import { registerTools } from './tools.ts';
import { registerFittingTools } from './fitting.ts';
import { INSTRUCTIONS, PROMPTS, SIGNED_IN_INSTRUCTIONS } from './knowhow.ts';
import { Ledger } from './ledger.ts';
import { registerLedgerTools } from './ledgerTools.ts';

export const SERVER_INFO = {
  name: 'sc-bosun-catalog',
  title: 'SC Bosun Catalog',
  version: '0.0.1',
} as const;

export function makeCatalog(env: CatalogEnv, fetchFn: typeof fetch = fetch): Catalog {
  return new Catalog(env, fetchFn);
}

/** The signed-in half, when the request carries a connection token (055). */
export function makeLedger(env: CatalogEnv, token: string | null, fetchFn: typeof fetch = fetch): Ledger | null {
  return token ? new Ledger(env, token, fetchFn) : null;
}

/** One McpServer per connection/request; the Catalog (and its caches) is shared.
 * The ledger is per request and never shared. */
export function makeServer(catalog: Catalog, ledger: Ledger | null = null): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions: ledger ? `${INSTRUCTIONS}\n\n${SIGNED_IN_INSTRUCTIONS}` : INSTRUCTIONS,
  });
  registerTools(server, catalog);
  registerFittingTools(server, catalog);
  if (ledger) registerLedgerTools(server, catalog, ledger);
  for (const p of PROMPTS) {
    const shape: Record<string, z.ZodString | z.ZodOptional<z.ZodString>> = {};
    for (const a of p.args) {
      const s = z.string().describe(a.description);
      shape[a.name] = a.required ? s : s.optional();
    }
    // zod 4 types the shape's output as unknown per key; the shape above
    // only ever holds strings, required or optional
    server.prompt(p.name, p.description, shape, (args) => ({
      messages: [
        {
          role: 'user' as const,
          content: { type: 'text' as const, text: p.build(args as Record<string, string | undefined>) },
        },
      ],
    }));
  }
  return server;
}
