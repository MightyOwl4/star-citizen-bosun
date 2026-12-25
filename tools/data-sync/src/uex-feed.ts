/**
 * The UEX monitor's feed (072): UEX's newest listings, read once a
 * minute for everybody. `marketplace_listings` with no filter answers
 * the newest 500 of the whole site; this module maps them, keeps the
 * ones it had not seen, and asks the database to check the watches.
 *
 * The box never reads a watch and never writes a hit — it inserts
 * feed rows and calls run_uex_watches() (migration 00128).
 *
 * "New" is "a listing id not seen before", never "newer than the last
 * one": UEX approves a listing minutes to hours after its date, so one
 * can enter the feed below its top.
 */
import type pg from 'pg';
import { UEX_BASE } from './uex.ts';

export interface FeedRow {
  listing_id: number;
  slug: string;
  title: string;
  operation: 'sell' | 'buy';
  uex_item_id: number | null;
  id_category: number | null;
  id_star_system: number | null;
  unit: string | null;
  price: number | null;
  currency: string | null;
  quality: number | null;
  location: string | null;
  listed_at: Date | null;
}

const TIMEOUT_MS = 20_000;
/** fewer rows than this from an unfiltered read means UEX answered oddly */
export const FEED_MIN_ROWS = 50;

const int = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && Number.isInteger(n) ? n : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t.slice(0, max);
};

/**
 * One listing as the feed table keeps it, or null when it is not
 * kept: only goods (type item) wanted to sell or to buy, not sold
 * out, with an id, a slug and a title. Services, contracts, rentals
 * and swaps are not watched (spec: what UEX's search covers as goods).
 */
export function mapFeedListing(raw: unknown): FeedRow | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = int(r.id);
  const slug = text(r.slug, 200);
  const title = text(r.title, 300);
  if (id === null || id <= 0 || slug === null || title === null) return null;
  if (r.type !== 'item') return null;
  if (r.operation !== 'sell' && r.operation !== 'buy') return null;
  if (r.is_sold_out === 1 || r.is_sold_out === true || r.is_sold_out === '1') return null;
  const quality = int(r.quality);
  const price = num(r.price);
  const added = int(r.date_added);
  const nonZero = (n: number | null) => (n === null || n <= 0 ? null : n);
  return {
    listing_id: id,
    slug,
    title,
    operation: r.operation,
    uex_item_id: nonZero(int(r.id_item)),
    id_category: nonZero(int(r.id_category)),
    id_star_system: nonZero(int(r.id_star_system)),
    unit: text(r.unit, 20),
    price: price !== null && price > 0 ? price : null,
    currency: text(r.currency, 12),
    // UEX files "no quality" as 0 or null; a real quality is 1–1000
    quality: quality !== null && quality >= 1 && quality <= 1000 ? quality : null,
    location: text(r.location, 200),
    listed_at: added !== null && added > 0 ? new Date(added * 1000) : null,
  };
}

/** the kept rows of one answer that the box has not seen, oldest
 * first — so `seq` grows in the order the listings were made */
export function newFeedRows(data: unknown[], known: ReadonlySet<number>): FeedRow[] {
  const seen = new Set<number>();
  const out: FeedRow[] = [];
  for (const raw of data) {
    const row = mapFeedListing(raw);
    if (!row || known.has(row.listing_id) || seen.has(row.listing_id)) continue;
    seen.add(row.listing_id);
    out.push(row);
  }
  return out.sort((a, b) => a.listing_id - b.listing_id);
}

/** the unfiltered feed, as UEX answers it */
export async function fetchFeed(token: string | undefined, fetchImpl: typeof fetch = fetch): Promise<unknown[]> {
  const res = await fetchImpl(`${UEX_BASE}/marketplace_listings`, {
    headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET marketplace_listings -> ${res.status}`);
  const body = (await res.json()) as { status?: unknown; data?: unknown };
  if (body.status !== 'ok' || !Array.isArray(body.data)) {
    throw new Error(`GET marketplace_listings -> status ${String(body.status).slice(0, 40)}`);
  }
  if (body.data.length < FEED_MIN_ROWS) {
    throw new Error(`GET marketplace_listings -> only ${body.data.length} rows`);
  }
  return body.data;
}

/** the listing ids the table still holds — the box's memory after a restart */
export async function knownListingIds(pool: pg.Pool): Promise<Set<number>> {
  const r = await pool.query<{ listing_id: string }>('select listing_id from uex_feed_listings');
  return new Set(r.rows.map((x) => Number(x.listing_id)));
}

const COLS = [
  'listing_id', 'slug', 'title', 'operation', 'uex_item_id', 'id_category', 'id_star_system',
  'unit', 'price', 'currency', 'quality', 'location', 'listed_at',
] as const;

export interface FeedTick {
  /** rows UEX answered */
  read: number;
  /** listings written, never seen before */
  fresh: number;
  /** hits the matcher wrote */
  hits: number;
}

/**
 * One tick: read the feed, write what is new, note the read, run the
 * matcher. `known` is the caller's memory of listing ids and is
 * updated in place; a listing another process wrote meanwhile is
 * skipped by the table's own unique rule.
 */
export async function runFeedTick(
  pool: pg.Pool,
  known: Set<number>,
  token: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<FeedTick> {
  const data = await fetchFeed(token, fetchImpl);
  const rows = newFeedRows(data, known);
  let fresh = 0;
  if (rows.length > 0) {
    const params: unknown[] = [];
    const tuples = rows.map((row) => {
      const at = params.length;
      for (const c of COLS) params.push(row[c]);
      return `(${COLS.map((_, i) => `$${at + i + 1}`).join(', ')})`;
    });
    const ins = await pool.query(
      `insert into uex_feed_listings (${COLS.join(', ')}) values ${tuples.join(', ')}
       on conflict (listing_id) do nothing`,
      params,
    );
    fresh = ins.rowCount ?? 0;
    for (const row of rows) known.add(row.listing_id);
  }
  // the ids UEX no longer lists are of no use to remember: the table
  // drops its rows after 48 hours, and the feed reaches back about as far
  if (known.size > 5000) {
    const live = new Set<number>();
    for (const raw of data) {
      const id = int((raw as Record<string, unknown> | null)?.id);
      if (id !== null && known.has(id)) live.add(id);
    }
    known.clear();
    for (const id of live) known.add(id);
  }
  await pool.query(`update uex_feed_state set read_at = now(), ok = true, new_rows = $1, note = null`, [fresh]);
  const hits = (await pool.query<{ n: number }>('select run_uex_watches() as n')).rows[0]?.n ?? 0;
  return { read: data.length, fresh, hits };
}

/** a read that failed is said where the tab can see it; the watches
 * that are due are not run — there is nothing new to check them
 * against, and their cursors wait */
export async function noteFeedFailure(pool: pg.Pool, error: unknown): Promise<void> {
  await pool.query(`update uex_feed_state set ok = false, note = $1`, [String(error).slice(0, 200)]);
}
