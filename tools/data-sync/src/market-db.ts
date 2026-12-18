/**
 * Market listings (feature 024) — the DB side of the daily market
 * sync: load the stored state the pure layer needs, write one day
 * back in a single transaction. Snapshots are append-only (on
 * conflict do nothing); listings and observations upsert; sellers and
 * estimates are replaced; daily stats upsert per day. 064: the
 * native unit per good and the tier bids are replaced each run.
 */
import type pg from 'pg';
import {
  addDays,
  type DailyStatRow,
  type EstimateRow,
  type ListingRow,
  type Observation,
  type SellerRow,
  type SnapshotRow,
  type TierBidRow,
} from './market.ts';
import type { NativeUnitRow, UnitMaterial } from './native-unit.ts';

export interface MarketState {
  priorListings: ListingRow[];
  priorObservations: Observation[];
  /** stored snapshots inside the blend window (+ the previous patch's first week) */
  snapshots: SnapshotRow[];
  puVersions: Array<{ version: string; seen_at: string }>;
  materialNameByUuid: Map<string, string>;
  bracketAverage: Map<string, number>;
  /** 024b: every persisted daily stat for the swept materials */
  dailyStats: DailyStatRow[];
  /** 024b: distinct listings ever seen per `uuid|quality|op` */
  lifetimeListings: Map<string, number>;
  /** 064: the catalog rows the native-unit rule reads */
  materials: UnitMaterial[];
}

export const SNAPSHOT_WINDOW_DAYS = 45;
export interface RecomputeScope {
  commodityUuids: string[];
  since: string;
}
const OBSERVATION_WINDOW_DAYS = 60;

export async function loadMarketState(
  pool: pg.Pool,
  itemIds: number[],
  today: string,
  /** 064 `--recompute-history`: every stored snapshot, not the blend window */
  opts: { allSnapshots?: boolean } = {},
): Promise<MarketState> {
  const [listings, observations, puVersions, materials, averages] = await Promise.all([
    pool.query<ListingRow & { date_added: Date | null; date_expiration: Date | null }>(
      `select id_listing::int as id_listing, uex_item_id, commodity_uuid, id_category, user_username,
              operation, unit, title, description, quality, price::float as price,
              price_old::float as price_old, is_sold_out, sold_out_on::text as sold_out_on,
              availability, date_added, date_expiration, first_seen::text as first_seen,
              last_seen::text as last_seen, qty_scu::float as qty_scu,
              price_per_scu::float as price_per_scu, per_scu_explicit, reliability, reason,
              native_unit, qty_pieces::float as qty_pieces, unit_price::float as unit_price
         from market_listings where uex_item_id = any($1)`,
      [itemIds],
    ),
    pool.query<Observation>(
      `select o.id_listing::int as id_listing, o.seen_on::text as seen_on, o.price::float as price,
              o.qty_scu::float as qty_scu, o.qty_pieces::float as qty_pieces, o.is_sold_out
         from market_listing_observations o
         join market_listings l using (id_listing)
        where l.uex_item_id = any($1) and o.seen_on > $2
        order by o.id_listing, o.seen_on`,
      [itemIds, addDays(today, -OBSERVATION_WINDOW_DAYS)],
    ),
    pool.query<{ version: string; seen_at: Date }>(
      'select version, seen_at from pu_versions order by seen_at',
    ),
    pool.query<UnitMaterial>(
      `select distinct on (uuid) uuid, name, kind, category, refines_to_uuid, has_harvestables
         from materials
        where game_version_id = (
          select id from game_versions where status = 'complete'
          order by id desc limit 1)`,
    ),
    pool.query<{ uex_item_id: number; quality_tier: number; price: number | null }>(
      `select uex_item_id, quality_tier,
              coalesce(price_avg_month, price_avg)::float as price
         from market_price_averages where operation = 'sell'`,
    ),
  ]);
  const pu = puVersions.rows.map((r) => ({ version: r.version, seen_at: r.seen_at.toISOString() }));
  const sorted = [...pu].sort((a, b) => a.seen_at.localeCompare(b.seen_at));
  const previous = sorted.at(-2);
  const [dailyStats, lifetime] = await Promise.all([
    pool.query<DailyStatRow>(
      `select d.commodity_uuid, d.quality, d.operation, d.seen_on::text as seen_on,
              d.game_version, d.median::float as median, d.p25::float as p25,
              d.p75::float as p75, d.price_min::float as price_min,
              d.price_max::float as price_max, d.n_reliable, d.n_unclassified, d.n_excluded,
              d.unit
         from market_daily_stats d
        where d.commodity_uuid in (
          select distinct commodity_uuid from market_listing_snapshots
           where uex_item_id = any($1) and commodity_uuid is not null)`,
      [itemIds],
    ),
    pool.query<{ commodity_uuid: string; quality: number; operation: string; n: number }>(
      `select commodity_uuid, quality, operation, count(distinct id_listing)::int as n
         from market_listing_snapshots
        where uex_item_id = any($1) and commodity_uuid is not null and quality is not null
        group by 1, 2, 3`,
      [itemIds],
    ),
  ]);
  const snapshots = await pool.query<SnapshotRow>(
    `select uex_history_id::int as uex_history_id, id_listing::int as id_listing, uex_item_id, commodity_uuid, operation, unit,
            currency, quality, price::float as price, game_version, star_system_code,
            seen_on::text as seen_on
       from market_listing_snapshots
      where uex_item_id = any($1)
        and (seen_on > $2 or (game_version = $3 and seen_on < $4))`,
    [
      itemIds,
      opts.allSnapshots ? '1970-01-01' : addDays(today, -SNAPSHOT_WINDOW_DAYS),
      previous?.version ?? '',
      previous ? addDays(previous.seen_at.slice(0, 10), 7) : '1970-01-01',
    ],
  );
  return {
    priorListings: listings.rows.map((r) => ({
      ...r,
      date_added: r.date_added ? r.date_added.toISOString() : null,
      date_expiration: r.date_expiration ? r.date_expiration.toISOString() : null,
    })),
    priorObservations: observations.rows,
    snapshots: snapshots.rows,
    puVersions: pu,
    materialNameByUuid: new Map(materials.rows.map((r) => [r.uuid, r.name])),
    bracketAverage: new Map(
      averages.rows
        .filter((r) => r.price !== null)
        .map((r) => [`${r.uex_item_id}|${r.quality_tier}`, r.price!]),
    ),
    dailyStats: dailyStats.rows,
    lifetimeListings: new Map(
      lifetime.rows.map((r) => [`${r.commodity_uuid}|${r.quality}|${r.operation}`, r.n]),
    ),
    materials: materials.rows,
  };
}

async function batch(
  client: pg.PoolClient,
  sql: (tuples: string) => string,
  rows: unknown[][],
): Promise<void> {
  const BATCH = 500;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const params: unknown[] = [];
    const tuples = chunk
      .map((r) => `(${r.map((v) => `$${params.push(v)}`).join(',')})`)
      .join(',');
    await client.query(sql(tuples), params);
  }
}

export interface MarketWriteCounts {
  snapshots: number;
  listings: number;
  observations: number;
  sellers: number;
  dailyStats: number;
  estimates: number;
}

export async function writeMarketDay(
  pool: pg.Pool,
  today: string,
  data: {
    snapshots: SnapshotRow[];
    listings: ListingRow[];
    observations: Observation[];
    sellers: SellerRow[];
    dailyStats: DailyStatRow[];
    estimates: EstimateRow[];
    /** 064: replaced when given */
    tierBids?: TierBidRow[];
    nativeUnits?: NativeUnitRow[];
  },
  /** the daily-stats window is recomputed from the loaded snapshots —
   * replace it for these materials so a reclassified day disappears */
  recompute?: RecomputeScope | RecomputeScope[],
): Promise<MarketWriteCounts> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await batch(
      client,
      (t) => `insert into market_listing_snapshots
        (uex_history_id, id_listing, uex_item_id, commodity_uuid, operation, unit, currency,
         quality, price, game_version, star_system_code, seen_on)
        values ${t} on conflict (uex_history_id) do nothing`,
      data.snapshots.map((s) => [s.uex_history_id, s.id_listing, s.uex_item_id, s.commodity_uuid,
        s.operation, s.unit, s.currency, s.quality, s.price, s.game_version, s.star_system_code,
        s.seen_on]),
    );
    await batch(
      client,
      (t) => `insert into market_listings
        (id_listing, uex_item_id, commodity_uuid, id_category, user_username, operation, unit,
         title, description, quality, price, price_old, is_sold_out, sold_out_on, availability,
         date_added, date_expiration, first_seen, last_seen, qty_scu, price_per_scu,
         per_scu_explicit, reliability, reason, fetched_at, native_unit, qty_pieces, unit_price)
        values ${t}
        on conflict (id_listing) do update set
          commodity_uuid = excluded.commodity_uuid, id_category = excluded.id_category,
          user_username = excluded.user_username, unit = excluded.unit, title = excluded.title,
          description = excluded.description, quality = excluded.quality, price = excluded.price,
          price_old = excluded.price_old, is_sold_out = excluded.is_sold_out,
          sold_out_on = excluded.sold_out_on, availability = excluded.availability,
          date_added = excluded.date_added, date_expiration = excluded.date_expiration,
          first_seen = excluded.first_seen, last_seen = excluded.last_seen,
          qty_scu = excluded.qty_scu, price_per_scu = excluded.price_per_scu,
          per_scu_explicit = excluded.per_scu_explicit, reliability = excluded.reliability,
          reason = excluded.reason, fetched_at = excluded.fetched_at,
          native_unit = excluded.native_unit, qty_pieces = excluded.qty_pieces,
          unit_price = excluded.unit_price`,
      data.listings.map((l) => [l.id_listing, l.uex_item_id, l.commodity_uuid, l.id_category,
        l.user_username, l.operation, l.unit, l.title, l.description, l.quality, l.price,
        l.price_old, l.is_sold_out, l.sold_out_on, l.availability, l.date_added,
        l.date_expiration, l.first_seen, l.last_seen, l.qty_scu, l.price_per_scu,
        l.per_scu_explicit, l.reliability, l.reason, new Date(), l.native_unit ?? 'scu',
        l.qty_pieces ?? null, l.unit_price === undefined ? l.price_per_scu : l.unit_price]),
    );
    await batch(
      client,
      (t) => `insert into market_listing_observations
        (id_listing, seen_on, price, qty_scu, is_sold_out, qty_pieces)
        values ${t} on conflict (id_listing, seen_on) do update set
          price = excluded.price, qty_scu = excluded.qty_scu, is_sold_out = excluded.is_sold_out,
          qty_pieces = excluded.qty_pieces`,
      data.observations.map((o) => [o.id_listing, o.seen_on, o.price, o.qty_scu, o.is_sold_out,
        o.qty_pieces ?? null]),
    );
    await client.query('delete from market_sellers');
    await batch(
      client,
      (t) => `insert into market_sellers
        (user_username, first_seen, last_seen, items, listings, live_listings, sold_out_share,
         lot_priced_share, patch_spanning, flagged_auto, flagged_manual, note, computed_on,
         stale_listings)
        values ${t}`,
      data.sellers.map((s) => [s.user_username, s.first_seen, s.last_seen, s.items, s.listings,
        s.live_listings, s.sold_out_share, s.lot_priced_share, s.patch_spanning, s.flagged_auto,
        s.flagged_manual, s.note, today, s.stale_listings]),
    );
    for (const scope of recompute ? [recompute].flat() : []) {
      await client.query(
        'delete from market_daily_stats where commodity_uuid = any($1) and seen_on >= $2',
        [scope.commodityUuids, scope.since],
      );
    }
    await batch(
      client,
      (t) => `insert into market_daily_stats
        (commodity_uuid, quality, operation, seen_on, game_version, median, p25, p75, price_min,
         price_max, n_reliable, n_unclassified, n_excluded, unit)
        values ${t} on conflict (commodity_uuid, quality, operation, seen_on) do update set
          unit = excluded.unit,
          game_version = excluded.game_version, median = excluded.median, p25 = excluded.p25,
          p75 = excluded.p75, price_min = excluded.price_min, price_max = excluded.price_max,
          n_reliable = excluded.n_reliable, n_unclassified = excluded.n_unclassified,
          n_excluded = excluded.n_excluded`,
      data.dailyStats.map((d) => [d.commodity_uuid, d.quality, d.operation, d.seen_on,
        d.game_version, d.median, d.p25, d.p75, d.price_min, d.price_max, d.n_reliable,
        d.n_unclassified, d.n_excluded, d.unit ?? 'scu']),
    );
    await client.query('delete from market_price_estimates');
    await batch(
      client,
      (t) => `insert into market_price_estimates
        (commodity_uuid, quality, operation, price_per_scu, blend_window, game_version,
         n_reliable, n_unclassified, n_storefront, n_sold_out, n_excluded, spread, unreliable,
         reason, computed_on, benchmark, benchmark_days, benchmark_patches, lifetime_listings,
         unit, unit_price)
        values ${t}`,
      data.estimates.map((e) => [e.commodity_uuid, e.quality, e.operation, e.price_per_scu,
        e.blend_window, e.game_version, e.n_reliable, e.n_unclassified, e.n_storefront,
        e.n_sold_out, e.n_excluded, e.spread, e.unreliable, e.reason, today, e.benchmark,
        e.benchmark_days, e.benchmark_patches, e.lifetime_listings, e.unit, e.unit_price]),
    );
    if (data.tierBids) {
      await client.query('delete from market_tier_bids');
      await batch(
        client,
        (t) => `insert into market_tier_bids
          (id_listing, commodity_uuid, tier, quality_min, quality_max, price, unit, first_seen,
           last_seen, computed_on)
          values ${t}`,
        data.tierBids.map((b) => [b.id_listing, b.commodity_uuid, b.tier, b.quality_min,
          b.quality_max, b.price, b.unit, b.first_seen, b.last_seen, today]),
      );
    }
    if (data.nativeUnits) {
      await client.query('delete from market_native_units');
      await batch(
        client,
        (t) => `insert into market_native_units (commodity_uuid, unit, rule, computed_on)
          values ${t}`,
        data.nativeUnits.map((u) => [u.commodity_uuid, u.unit, u.rule, today]),
      );
    }
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
  return {
    snapshots: data.snapshots.length,
    listings: data.listings.length,
    observations: data.observations.length,
    sellers: data.sellers.length,
    dailyStats: data.dailyStats.length,
    estimates: data.estimates.length,
  };
}
