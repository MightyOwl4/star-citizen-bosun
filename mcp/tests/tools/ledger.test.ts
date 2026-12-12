import { describe, expect, it } from 'vitest';
import { Catalog } from '../../src/catalog.ts';
import { Ledger, LedgerError, REVOKED_MESSAGE, tokenFromHeader } from '../../src/ledger.ts';
import { ledgerImpls } from '../../src/ledgerTools.ts';
import { makeServer } from '../../src/server.ts';
import { fixtureFetch } from '../helpers.ts';
import { BP, I, L, M, V, world } from '../fixtures.ts';

const env = { supabaseUrl: 'https://db.example', anonKey: 'anon' };
const TOKEN = 'bsn_' + 'a'.repeat(64);

const SECTIONS: Record<string, unknown> = {
  materials: {
    holdings: [
      { id: 1, material_uuid: M.copper, item_uuid: null, location_uuid: L.daymar, quality: 970, quantity: 12.5, unit: 'scu', updated_at: '2026-12-01T10:00:00Z' },
      { id: 2, material_uuid: M.copper, item_uuid: null, location_uuid: L.daymar, quality: 500, quantity: 3, unit: 'scu', updated_at: '2026-12-02T10:00:00Z' },
      { id: 3, material_uuid: null, item_uuid: I.pistol, location_uuid: L.daymar, quality: null, quantity: 2, unit: 'count', updated_at: '2026-12-02T10:00:00Z' },
    ],
    boxes: [{ holding_id: 1, capacity_scu: 8, fill_scu: 8, count: 1, source: 'scan' }],
    slot_qualities: [],
    compositions: [],
    truncated: false,
  },
  wishlist: {
    entries: [
      { id: 7, blueprint_uuid: BP.pistol, preset_id: 3, count: 4, tier: 0, position: 0, crafted_count: 1, last_crafted_at: null, archived_at: null, set_group: null },
      { id: 8, blueprint_uuid: BP.frame, preset_id: null, count: 1, tier: 1, position: 0, crafted_count: 1, last_crafted_at: null, archived_at: '2026-11-01T00:00:00Z', set_group: null },
    ],
    offsets: [],
  },
  presets: {
    presets: [{ id: 3, item_uuid: I.pistol, name: 'Best', is_default: true, mode: null }],
    values: [{ preset_id: 3, ordinal: 1, quality: 900, quality_max: 950 }],
  },
  fleet: {
    ships: [{ id: 's1', vehicle_uuid: V.cutterBase, name: 'Little One', group_label: null, position: 0 }],
    loadout: [{ ship_id: 's1', slot_key: '1', item_uuid: I.pistol, holding_id: 3, quality: null }],
  },
};

/** the fixture catalog, plus mcp_read answering for one known token */
function fetchWith(seen: { body?: any; headers?: Headers } = {}): typeof fetch {
  const base = fixtureFetch(world());
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith('/rest/v1/rpc/mcp_read')) return base(input, init);
    const body = JSON.parse(String(init?.body));
    seen.body = body;
    seen.headers = new Headers(init?.headers);
    if (body.p_token !== TOKEN) {
      return new Response(JSON.stringify({ code: 'P0001', message: 'invalid_grant' }), { status: 400 });
    }
    return new Response(JSON.stringify(SECTIONS[body.p_what]), { status: 200 });
  }) as typeof fetch;
}

describe('connection token', () => {
  it('is taken from a Bearer header only when it is ours', () => {
    expect(tokenFromHeader(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHeader(`bearer ${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHeader('Bearer eyJhbGciOi.some.jwt')).toBeNull(); // not a Supabase session, ever
    expect(tokenFromHeader('Bearer bsn_short')).toBeNull();
    expect(tokenFromHeader(undefined)).toBeNull();
  });

  it('travels in the body; the header carries only the public key', async () => {
    const seen: { body?: any; headers?: Headers } = {};
    await new Ledger(env, TOKEN, fetchWith(seen)).read('materials');
    expect(seen.body).toEqual({ p_token: TOKEN, p_what: 'materials', p_args: {} });
    expect(seen.headers?.get('authorization')).toBe('Bearer anon');
    expect(seen.headers?.get('apikey')).toBe('anon');
  });

  it('a revoked or wrong token says so in words', async () => {
    const bad = new Ledger(env, 'bsn_' + 'b'.repeat(64), fetchWith());
    await expect(bad.read('materials')).rejects.toMatchObject({ revoked: true, message: REVOKED_MESSAGE });
    await expect(bad.read('materials')).rejects.toBeInstanceOf(LedgerError);
  });
});

describe('the my… tools exist only signed in', () => {
  const toolNames = (ledger: Ledger | null) =>
    Object.keys((makeServer(new Catalog(env, fetchWith()), ledger) as any)._registeredTools);

  it('signed out: the public list, unchanged', () => {
    expect(toolNames(null).filter((n) => n.startsWith('my_'))).toEqual([]);
    expect(toolNames(null)).toHaveLength(15);
  });

  it('signed in: six more', () => {
    expect(toolNames(new Ledger(env, TOKEN, fetchWith())).filter((n) => n.startsWith('my_')).sort()).toEqual(
      ['my_fleet', 'my_history', 'my_locker', 'my_materials', 'my_presets', 'my_wishlist'],
    );
  });
});

describe('my_materials', () => {
  const run = (args = {}) => {
    const f = fetchWith();
    return ledgerImpls.my_materials(new Catalog(env, f), new Ledger(env, TOKEN, f), args);
  };

  it('summarises per subject by default — never the raw rows', async () => {
    const out = await run();
    expect(out).not.toHaveProperty('rows');
    expect((out as any).summary).toEqual([
      { name: 'Copper', kind: 'material', total: 15.5, unit: 'scu', quality: '500–970', places: 1 },
      { name: 'Scourge Pistol', kind: 'item', total: 2, unit: 'count', quality: null, places: 1 },
    ]);
    expect(out.notes.join(' ')).toMatch(/NOT subtracted/); // held is not free
  });

  it('filters to exact rows with place, quality and boxes', async () => {
    const out = await run({ subject: 'copper', min_quality: 900 });
    expect((out as any).rows).toEqual([
      { name: 'Copper', kind: 'material', location: 'Daymar', quality: 970, quantity: 12.5, unit: 'scu', boxes: ['1× 8 SCU box'], updated_at: '2026-12-01' },
    ]);
  });
});

describe('my_wishlist and my_fleet', () => {
  it('names the item, counts what remains, carries the preset, hides archived', async () => {
    const f = fetchWith();
    const out = await ledgerImpls.my_wishlist(new Catalog(env, f), new Ledger(env, TOKEN, f));
    expect(out.entries).toHaveLength(1);
    expect(out.entries[0]).toMatchObject({ item: 'Scourge Pistol', wanted: 4, crafted: 1, remaining: 3, priority: 'high', preset: 'Best', slot_qualities: ['900–950'] });
  });

  it('lists ships with what was changed from stock', async () => {
    const f = fetchWith();
    const out = await ledgerImpls.my_fleet(new Catalog(env, f), new Ledger(env, TOKEN, f));
    expect(out.ships).toEqual([
      { model: 'Cutter', name: 'Little One', changed_from_stock: [{ slot: '1', item: 'Scourge Pistol', quality: null, from_stash: true }] },
    ]);
  });
});
