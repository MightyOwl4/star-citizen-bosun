// The signed-in half (spec 055): one player's own ledger, read through
// a Bosun connection token. The token is NOT a Supabase session — it
// reaches exactly one database function, mcp_read, which only selects
// (migration 00101). Nothing here is cached across requests: a ledger
// is one player's and changes by the minute.
import type { CatalogEnv } from './env.ts';

/** `bsn_` + 64 hex — anything else is not ours and is ignored. */
export const TOKEN_RE = /^bsn_[0-9a-f]{64}$/;

/** Pull a connection token out of an Authorization header, if one is there. */
export function tokenFromHeader(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec((header ?? '').trim());
  return m && TOKEN_RE.test(m[1]) ? m[1] : null;
}

export class LedgerError extends Error {
  constructor(
    message: string,
    /** the connection itself is the problem (revoked / wrong token) */
    readonly revoked: boolean,
  ) {
    super(message);
    this.name = 'LedgerError';
  }
}

export const REVOKED_MESSAGE =
  'This Bosun connection was revoked or its token is wrong — make a new one in Bosun → Settings → Connections and update the client configuration. The public Catalog tools still work.';

export type Section = 'whoami' | 'materials' | 'wishlist' | 'presets' | 'fleet' | 'locker' | 'history' | 'blueprints';

export class Ledger {
  constructor(
    private readonly env: CatalogEnv,
    private readonly token: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async read<T>(what: Section, args: Record<string, unknown> = {}): Promise<T> {
    // called as a plain function, never as `this.fetchFn(…)`: on Cloudflare
    // Workers the global fetch refuses any other `this` ("Illegal
    // invocation") — Node does not care, so no test here catches it
    const send = this.fetchFn;
    const res = await send(`${this.env.supabaseUrl}/rest/v1/rpc/mcp_read`, {
      method: 'POST',
      headers: {
        apikey: this.env.anonKey,
        authorization: `Bearer ${this.env.anonKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ p_token: this.token, p_what: what, p_args: args }),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      if (body.includes('invalid_grant')) throw new LedgerError(REVOKED_MESSAGE, true);
      throw new LedgerError(`ledger read failed: HTTP ${res.status}`, false);
    }
    return (await res.json()) as T;
  }
}

// ---- row shapes mcp_read returns (to_jsonb of the tables, minus user_id) ----
export interface HoldingRow {
  id: number;
  material_uuid: string | null;
  item_uuid: string | null;
  location_uuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  updated_at: string;
}
export interface BoxRow { holding_id: number; capacity_scu: number; fill_scu: number; count: number; source: string }
export interface MaterialsSection {
  holdings: HoldingRow[];
  boxes: BoxRow[];
  slot_qualities: { holding_id: number; slot_ordinal: number; quality: number }[];
  compositions: { holding_id: number; material_uuid: string; quality: number | null }[];
  truncated: boolean;
}
export interface WishlistSection {
  entries: {
    id: number; blueprint_uuid: string; preset_id: number | null; count: number; tier: number;
    position: number; crafted_count: number; last_crafted_at: string | null; archived_at: string | null;
    set_group: string | null;
  }[];
  offsets: { entry_id: number; subject_uuid: string; priority_offset: number; slot_ordinal: number | null }[];
}
export interface PresetsSection {
  presets: { id: number; item_uuid: string; name: string; is_default: boolean; mode: string | null }[];
  values: { preset_id: number; ordinal: number; quality: number | null; quality_max: number | null }[];
}
/** uuids of the blueprints the player marked as owned */
export interface BlueprintsSection {
  owned: string[];
}
export interface FleetSection {
  ships: { id: string; vehicle_uuid: string; name: string; group_label: string | null; position: number }[];
  loadout: { ship_id: string; slot_key: string; item_uuid: string | null; holding_id: number | null; quality: number | null }[];
}
export interface LockerSection {
  kits: { id: string; location_uuid: string | null; name: string }[];
  slots: { kit_id: string; slot_key: string; item_uuid: string | null; holding_id: number | null; quality: number | null; from_stash: boolean }[];
  sets: { id: string; name: string }[];
  set_pieces: { set_id: string; item_uuid: string; quality: number | null }[];
}
interface Line { material_uuid: string | null; item_uuid: string | null; quality: number | null; quantity: number; unit: string }
export interface HistorySection {
  crafts: { id: number; blueprint_uuid: string; item_uuid: string; quality: number | null; location_uuid: string | null; crafted_at: string }[];
  refinery_orders: { id: number; location_uuid: string | null; order_number: number | null; status: string; captured_at: string; eta: string | null }[];
  refinery_yields: { order_id: number; material_uuid: string; quality: number | null; yield_cscu: number; done_cscu: number | null }[];
  trades: { id: number; direction: string; facility: string; location_uuid: string | null; traded_at: string }[];
  trade_lines: (Line & { trade_id: number; unit_price: number | null; amount: number | null })[];
  transits: { id: number; means: string; carrier: string | null; origin_uuid: string | null; destination_uuid: string | null; status: string; started_at: string; ended_at: string | null }[];
  transit_cargo: (Line & { transit_id: number })[];
  limit: number;
}
