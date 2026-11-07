/** fetch helpers + the API's shapes — no query lib, this is a local tool */

export type AdminEnv = 'prod' | 'dev';

export interface Meta {
  env: AdminEnv;
  host: string;
  db: string;
  hasAuth: boolean;
  available: AdminEnv[];
}

export interface Overview {
  totals: {
    users: number;
    holdings: number;
    lenses: number;
    lens_shares: number;
    lens_shares_live: number;
    lens_shares_one_off: number;
    lens_shares_burned: number;
    ship_shares: number;
    ship_shares_revoked: number;
  };
  signups: Array<{ day: string; n: number }>;
  activity: Array<{ day: string; changes: number; users: number }>;
}

export interface UserRow {
  id: string;
  handle: string;
  created_at: string;
  last_sign_in_at: string | null;
  holdings: number;
  last_activity: string | null;
  lens_shares: number;
  ship_shares: number;
}

export interface LensShare {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  live: boolean;
  one_off: boolean;
  consumed_at: string | null;
  discord_name: string | null;
  recorded_build: string | null;
  snapshot_at: string;
  created_at: string;
  lens_name: string | null;
}

export interface ShipShare {
  slug: string;
  created_at: string;
  snapshot_at: string | null;
  revoked_at: string | null;
  ship_name: string | null;
}

export interface UserDetail {
  user: { id: string; handle: string; created_at: string; last_sign_in_at: string | null };
  counts: {
    holdings: number;
    lenses: number;
    wishlist: number;
    trades: number;
    refinery_orders: number;
    transits: number;
    ships: number;
    locker_kits: number;
    crafts: number;
    last_activity: string | null;
    changes_14d: number;
  };
  lensShares: LensShare[];
  shipShares: ShipShare[];
}

/** a path segment from DB data (slug, user id) — percent-encoded so a
 * minted "../users/<id>" stays a string, never a route (038 H2) */
export const seg = (value: string): string => encodeURIComponent(value);

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // the API refuses mutations without this header (038 M6): a cross-
  // site form cannot set it, a same-origin fetch can
  const headers = new Headers(init?.headers);
  headers.set('x-bosun-admin', '1');
  const r = await fetch(path, { ...init, headers });
  if (!r.ok) {
    const body = await r.text();
    try {
      throw new Error((JSON.parse(body) as { error?: string }).error ?? body);
    } catch (e) {
      throw e instanceof Error ? e : new Error(body);
    }
  }
  return (await r.json()) as T;
}

export const fmtDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
