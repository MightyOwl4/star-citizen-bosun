// The tool boundary (security audit 2026-12-18, F-34 / SVC-12), seen
// from where a client stands: a real MCP client over an in-memory
// transport, so what is asserted is what an AI chat would be handed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Catalog } from '../src/catalog.ts';
import { describeFailure, GENERIC_FAILURE, guarded, MAX_SLOT_INPUTS, MAX_TEXT, MAX_TIMESTAMP, PublicError } from '../src/guard.ts';
import { Ledger, REVOKED_MESSAGE } from '../src/ledger.ts';
import { RestError } from '../src/rest.ts';
import { makeServer } from '../src/server.ts';
import { fixtureFetch } from './helpers.ts';
import { world } from './fixtures.ts';

const env = { supabaseUrl: 'https://db.example', anonKey: 'anon' };
const TOKEN = 'bsn_' + 'a'.repeat(64);

// what a database says when it refuses: every word of it is inside information
const DB_SAYS = JSON.stringify({
  code: '42501',
  message: 'permission denied for table holdings_private',
  hint: 'policy "own rows" on column user_id',
});
const INSIDE = /permission denied|holdings_private|own rows|user_id|42501/;

type Result = { isError?: boolean; content: { type: string; text: string }[] };

async function connect(fetchFn: typeof fetch, signedIn = false) {
  const catalog = new Catalog(env, fetchFn);
  const server = makeServer(catalog, signedIn ? new Ledger(env, TOKEN, fetchFn) : null);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'guard-test', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  /** the answer as a client gets it — a refusal by the protocol counts as an error answer */
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Result> => {
    try {
      return (await client.callTool({ name, arguments: args })) as Result;
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: (e as Error).message }] };
    }
  };
  return { client, call };
}

const said = (r: Result) => r.content.map((c) => c.text).join('\n');

/** a fetch that counts its calls, on top of the fixture catalog */
function counting(base: typeof fetch = fixtureFetch(world())) {
  const state = { calls: 0 };
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    state.calls += 1;
    return base(input, init);
  }) as typeof fetch;
  return { f, state };
}

afterEach(() => vi.restoreAllMocks());

describe('a failure behind a tool', () => {
  it('the database refusing: the client gets the fixed sentence, the log gets the detail', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const refuse = (async () => new Response(DB_SAYS, { status: 403 })) as typeof fetch;
    const { call } = await connect(refuse);

    const r = await call('find_entity', { query: 'copper' });
    expect(r.isError).toBe(true);
    expect(said(r)).toBe(GENERIC_FAILURE);
    expect(said(r)).not.toMatch(INSIDE);

    const line = logged.mock.calls.map((c) => String(c[0])).join('\n');
    expect(line).toContain('"tool":"find_entity"');
    expect(line).toContain('"status":403');
    expect(line).toContain('holdings_private'); // the detail is kept — on the server
    expect(line).not.toContain('copper'); // the question is not logged
  });

  it('every public tool answers a refusing database the same way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refuse = (async () => new Response(DB_SAYS, { status: 500 })) as typeof fetch;
    const { call } = await connect(refuse);
    const calls: [string, Record<string, unknown>][] = [
      ['list_builds', {}],
      ['find_entity', { query: 'copper' }],
      ['list_materials', {}],
      ['material_sources', { material: 'copper' }],
      ['get_material', { material: 'copper' }],
      ['get_blueprint', { item: 'pistol' }],
      ['crafting_cost', { item: 'pistol' }],
      ['craft_outcome', { item: 'pistol' }],
      ['dismantle_returns', { item: 'pistol' }],
      ['where_to_find', { material: 'copper' }],
      ['price_estimate', { material: 'copper', quality: 500 }],
      ['ship_ports', { ship: 'cutter' }],
      ['fitting_candidates', { type: 'Cooler' }],
      ['get_component', { item: 'cooler' }],
    ];
    for (const [name, args] of calls) {
      const r = await call(name, args);
      expect(said(r), name).toBe(GENERIC_FAILURE);
      expect(r.isError, name).toBe(true);
    }
  });

  it('a network failure or a broken body says no more than that either', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = (async () => {
      throw new TypeError('fetch failed: connect ECONNREFUSED 10.20.30.40:5432');
    }) as typeof fetch;
    const r1 = await (await connect(down)).call('list_builds');
    expect(said(r1)).toBe(GENERIC_FAILURE);

    const html = (async () => new Response('<html>gateway 10.20.30.40 says no</html>', { status: 200 })) as typeof fetch;
    const r2 = await (await connect(html)).call('list_builds');
    expect(said(r2)).toBe(GENERIC_FAILURE);
  });

  it('signed in: a catalog failure under a my… tool is the fixed sentence; a revoked token still says so in words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // the ledger answers, the catalog behind the names does not
    const half = (async (input: string | URL | Request) =>
      String(input).endsWith('/rest/v1/rpc/mcp_read')
        ? new Response(JSON.stringify({ holdings: [], boxes: [], slot_qualities: [], compositions: [], truncated: false }), { status: 200 })
        : new Response(DB_SAYS, { status: 403 })) as typeof fetch;
    const r = await (await connect(half, true)).call('my_materials');
    expect(said(r)).toBe(GENERIC_FAILURE);

    const base = fixtureFetch(world());
    const revoked = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).endsWith('/rest/v1/rpc/mcp_read')
        ? new Response(JSON.stringify({ code: 'P0001', message: 'invalid_grant' }), { status: 400 })
        : base(input, init)) as typeof fetch;
    const r2 = await (await connect(revoked, true)).call('my_materials');
    expect(r2.isError).toBeFalsy(); // an answer to read, not a failure to retry
    expect(said(r2)).toContain(REVOKED_MESSAGE);
  });

  it('a message written for the client is shown as written', async () => {
    const { call } = await connect(fixtureFetch(world()));
    const r = await call('list_materials', { channel: 'TECH-PREVIEW' });
    expect(r.isError).toBe(true);
    expect(said(r)).toContain('no complete snapshot for channel TECH-PREVIEW');
  });
});

describe('guarded', () => {
  it('passes a value through, shows a PublicError, hides the rest', async () => {
    const lines: string[] = [];
    const log = (l: string) => lines.push(l);
    expect(await guarded('t', async () => ({ ok: 1 }), log)).toEqual({ content: [{ type: 'text', text: '{\n "ok": 1\n}' }] });
    const shown = await guarded('t', async () => { throw new PublicError('say this'); }, log);
    expect(shown).toMatchObject({ isError: true });
    expect(shown.content[0].text).toContain('say this');
    expect(lines).toEqual([]);

    const hidden = await guarded('t', async () => { throw new RestError('holdings', 403, DB_SAYS); }, log);
    expect(hidden.content[0].text).toBe(GENERIC_FAILURE);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ tool: 't', error: 'RestError', status: 403, message: 'holdings: HTTP 403' });
  });

  it('a RestError keeps what the database said out of its message', () => {
    const e = new RestError('holdings', 403, DB_SAYS);
    expect(e.message).toBe('holdings: HTTP 403');
    expect(e.message).not.toMatch(INSIDE);
    expect(e.detail).toBe(DB_SAYS);
    expect(describeFailure('x', 'a string, not an Error')).toContain('"message":"a string, not an Error"');
  });
});

describe('argument length caps', () => {
  const LONG = 'q'.repeat(MAX_TEXT + 1);

  it('an over-long name is refused before anything is read, and is not echoed back', async () => {
    const { f, state } = counting();
    const { call } = await connect(f);
    for (const [name, args] of [
      ['find_entity', { query: LONG }],
      ['get_material', { material: LONG }],
      ['get_blueprint', { item: LONG }],
      ['list_materials', { category: LONG }],
      ['ship_ports', { ship: LONG }],
      ['craft_outcome', { item: 'pistol', inputs: [{ slot: LONG, quality: 500 }] }],
    ] as [string, Record<string, unknown>][]) {
      const r = await call(name, args);
      expect(r.isError, name).toBe(true);
      expect(said(r), name).not.toContain(LONG);
      expect(said(r).length, name).toBeLessThan(600);
    }
    expect(state.calls).toBe(0);
  });

  it('a name of exactly the cap is still a question', async () => {
    const { call } = await connect(fixtureFetch(world()));
    const r = await call('find_entity', { query: 'q'.repeat(MAX_TEXT) });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(said(r)).matches).toEqual([]);
  });

  it('lists are capped too', async () => {
    const { f, state } = counting();
    const { call } = await connect(f, true);
    const tooMany = Array.from({ length: MAX_SLOT_INPUTS + 1 }, (_, i) => ({ slot: `s${i}`, quality: 500 }));
    expect((await call('craft_outcome', { item: 'pistol', inputs: tooMany })).isError).toBe(true);
    expect((await call('find_entity', { query: 'copper', kinds: ['material', 'item', 'vehicle', 'material'] })).isError).toBe(true);
    expect((await call('my_blueprints', { items: [LONG] })).isError).toBe(true);
    expect((await call('my_blueprints', { items: Array.from({ length: 31 }, () => 'genoa') })).isError).toBe(true);
    expect((await call('my_history', { before: '2'.repeat(MAX_TIMESTAMP + 1) })).isError).toBe(true);
    expect((await call('my_materials', { subject: LONG })).isError).toBe(true);
    expect(state.calls).toBe(0);
  });

  it('no tool, signed in or not, takes an unbounded string or list', async () => {
    const { client } = await connect(fixtureFetch(world()), true);
    const { tools } = await client.listTools();
    expect(tools.length).toBe(22);
    const loose: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (!node || typeof node !== 'object') return;
      const n = node as Record<string, unknown>;
      if (n.type === 'string' && !Array.isArray(n.enum) && n.const === undefined) {
        if (typeof n.maxLength !== 'number' || n.maxLength > MAX_TEXT) loose.push(`${path} (string)`);
      }
      if (n.type === 'array' && typeof n.maxItems !== 'number') loose.push(`${path} (array)`);
      for (const [k, v] of Object.entries(n)) {
        if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}.${k}[${i}]`));
        else walk(v, `${path}.${k}`);
      }
    };
    for (const t of tools) walk(t.inputSchema, t.name);
    expect(loose).toEqual([]);
  });

  it('prompt arguments are capped as well', async () => {
    const { client } = await connect(fixtureFetch(world()));
    await expect(client.getPrompt({ name: 'craft-plan', arguments: { item: LONG } })).rejects.toThrow();
    const ok = await client.getPrompt({ name: 'craft-plan', arguments: { item: 'Scourge Pistol' } });
    expect(ok.messages).toHaveLength(1);
  });
});
