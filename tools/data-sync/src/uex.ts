/**
 * UEX API 2.0 client + price-sync mapping (feature 008).
 *
 * Three GETs cover everything: marketplace_prices_averages_all
 * (player market, per item × UEX quality bracket × buy/sell),
 * commodities_prices_all (every terminal), and commodities (the
 * id → game-uuid map + per-commodity baseline averages). Bearer token
 * from the user's UEX "My Apps" registration. Schemas are deliberately
 * tolerant (nullable/optional everywhere): UEX's ToS reserves the
 * right to evolve responses, and a sync must fail soft, not brittle.
 */
import { z } from 'zod';
import type pg from 'pg';

export const UEX_BASE = 'https://api.uexcorp.uk/2.0';

// UEX serves numerics inconsistently — prices arrive as STRINGS
// ("50000"), counts as numbers. Coerce non-empty strings, keep
// null/undefined, let NaN fail validation.
const num = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
  z.number().nullish(),
);

const envelope = z.object({ status: z.string(), data: z.array(z.unknown()) });

const marketAvgSchema = z.object({
  id_item: z.number(),
  item_uuid: z.string().nullish(),
  item_name: z.string().nullish(),
  quality_tier: z.number(),
  operation: z.enum(['buy', 'sell']),
  currency: z.string().nullish(),
  unit: z.string().nullish(),
  listings_count: num,
  price_avg: num,
  price_avg_week: num,
  price_avg_month: num,
  game_version: z.string().nullish(),
});

const terminalPriceSchema = z.object({
  id: z.number(),
  id_commodity: z.number(),
  id_terminal: z.number(),
  commodity_name: z.string().nullish(),
  terminal_name: z.string().nullish(),
  quality: num,
  price_buy: num,
  price_sell: num,
  scu_sell_stock: num,
});

const commoditySchema = z.object({
  id: z.number(),
  uuid: z.string().nullish(),
  id_item: z.number().nullish(),
  name: z.string(),
  is_raw: z.number().nullish(),
  price_buy: num,
  price_sell: num,
});

export interface MarketAvgRow {
  /** resolved catalog uuid (equipment: UEX's; commodities: name-matched) */
  item_uuid: string | null;
  item_name: string | null;
  uex_item_id: number;
  quality_tier: number;
  operation: 'buy' | 'sell';
  listings_count: number;
  price_avg: number | null;
  price_avg_week: number | null;
  price_avg_month: number | null;
  currency: string | null;
  unit: string | null;
  game_version: string | null;
}

export interface TerminalPriceRow {
  uex_price_id: number;
  uex_commodity_id: number;
  commodity_uuid: string | null;
  commodity_name: string;
  uex_terminal_id: number;
  terminal_name: string;
  quality: number | null;
  price_buy: number | null;
  price_sell: number | null;
  scu_sell_stock: number | null;
}

export interface CommodityAvgRow {
  uex_commodity_id: number;
  commodity_uuid: string | null;
  commodity_name: string;
  price_buy_avg: number | null;
  price_sell_avg: number | null;
}

export async function fetchUex(path: string, token: string, base = UEX_BASE): Promise<unknown[]> {
  const res = await fetch(`${base}/${path}`, {
    headers: { accept: 'application/json', authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  const parsed = envelope.parse(await res.json());
  if (parsed.status !== 'ok') throw new Error(`GET ${path} -> status ${parsed.status}`);
  return parsed.data;
}

/**
 * Player-market rows. Live finding (2026-07-19): only equipment items
 * carry a game uuid — commodity rows (the ones miners care about) have
 * item_uuid null and join via UEX item id + name resolution instead.
 * Duplicate (id, tier, operation) keys (per-currency/unit splits) keep
 * the best-evidenced record.
 */
export function mapMarketAverages(data: unknown[]): MarketAvgRow[] {
  const byKey = new Map<string, MarketAvgRow>();
  for (const raw of data) {
    const p = marketAvgSchema.safeParse(raw);
    if (!p.success) continue;
    const d = p.data;
    if (d.quality_tier < 0 || d.quality_tier > 7) continue;
    const row: MarketAvgRow = {
      item_uuid: d.item_uuid ?? null,
      item_name: d.item_name ?? null,
      uex_item_id: d.id_item,
      quality_tier: d.quality_tier,
      operation: d.operation,
      listings_count: d.listings_count ?? 0,
      price_avg: d.price_avg ?? null,
      price_avg_week: d.price_avg_week ?? null,
      price_avg_month: d.price_avg_month ?? null,
      currency: d.currency ?? null,
      unit: d.unit ?? null,
      game_version: d.game_version ?? null,
    };
    const key = `${row.uex_item_id}|${row.quality_tier}|${row.operation}`;
    const prev = byKey.get(key);
    if (!prev || row.listings_count > prev.listings_count) byKey.set(key, row);
  }
  return [...byKey.values()];
}

// ---- catalog uuid resolution ---------------------------------------

export interface CatalogMaterial {
  uuid: string;
  name: string;
  kind: string;
}

export interface UexCommodityLink {
  name: string;
  isRaw: boolean;
}

/**
 * Raw vs refined form of a catalog material. The NAME decides first —
 * "(Ore)", "(Raw)", "Unrefined" — because the wiki files refined metals
 * like "Iron (Metal)" under kind raw_resource too (live finding
 * 2026-08-23: Iron prices landed on the ore); `kind` is the fallback for
 * names that carry no hint.
 */
export function isRawMaterial(m: { name: string; kind: string }): boolean {
  if (/\((ore|raw)\)|unrefined/i.test(m.name)) return true;
  if (/\((metal|mineral|gem|processedgoods|refined)\)/i.test(m.name)) return false;
  return m.kind === 'raw_resource';
}

/** "Stileron (Metal)" / "Stileron (Ore) (UnrefinedOres)" → "stileron" */
export function normalizeCommodityName(name: string): string {
  return name.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
}

/**
 * Name-based resolver: UEX commodity names are clean ("Stileron"); our
 * material names carry classifying suffixes. The raw/refined split is
 * decided by UEX's is_raw flag vs our material kind, preferring the
 * refined form on ambiguity (the marketplace trades refined output).
 */
export function buildUuidResolver(
  materials: CatalogMaterial[],
  linkByItemId: Map<number, UexCommodityLink>,
): (row: MarketAvgRow) => string | null {
  const byBase = new Map<string, { refined: string | null; raw: string | null }>();
  for (const m of materials) {
    const base = normalizeCommodityName(m.name);
    const slot = byBase.get(base) ?? { refined: null, raw: null };
    if (isRawMaterial(m)) slot.raw ??= m.uuid;
    else slot.refined ??= m.uuid;
    byBase.set(base, slot);
  }
  const resolveName = (name: string, isRaw: boolean): string | null => {
    const slot = byBase.get(normalizeCommodityName(name));
    if (!slot) return null;
    return isRaw ? (slot.raw ?? slot.refined) : (slot.refined ?? slot.raw);
  };
  return (row) => {
    if (row.item_uuid) return row.item_uuid;
    const link = linkByItemId.get(row.uex_item_id);
    if (link) return resolveName(link.name, link.isRaw);
    if (row.item_name) return resolveName(row.item_name, false);
    return null;
  };
}

export function mapTerminalPrices(
  data: unknown[],
  uuidByCommodityId: Map<number, string>,
): TerminalPriceRow[] {
  const rows: TerminalPriceRow[] = [];
  for (const raw of data) {
    const p = terminalPriceSchema.safeParse(raw);
    if (!p.success) continue;
    const d = p.data;
    rows.push({
      uex_price_id: d.id,
      uex_commodity_id: d.id_commodity,
      commodity_uuid: uuidByCommodityId.get(d.id_commodity) ?? null,
      commodity_name: d.commodity_name ?? `(commodity ${d.id_commodity})`,
      uex_terminal_id: d.id_terminal,
      terminal_name: d.terminal_name ?? `(terminal ${d.id_terminal})`,
      quality: d.quality != null && d.quality >= 0 && d.quality <= 1000 ? d.quality : null,
      price_buy: d.price_buy ?? null,
      price_sell: d.price_sell ?? null,
      scu_sell_stock: d.scu_sell_stock ?? null,
    });
  }
  return rows;
}

/**
 * The commodities list triples as: baseline averages, the commodity →
 * marketplace-item link, and the raw/refined flags feeding name
 * resolution. UEX's own uuid field is empty in practice — the caller
 * fills commodity_uuid via the resolver.
 */
export function mapCommodities(data: unknown[]): {
  averages: CommodityAvgRow[];
  uuidById: Map<number, string>;
  linkByItemId: Map<number, UexCommodityLink>;
  flagsById: Map<number, UexCommodityLink>;
} {
  const averages: CommodityAvgRow[] = [];
  const uuidById = new Map<number, string>();
  const linkByItemId = new Map<number, UexCommodityLink>();
  const flagsById = new Map<number, UexCommodityLink>();
  for (const raw of data) {
    const p = commoditySchema.safeParse(raw);
    if (!p.success) continue;
    const d = p.data;
    const link = { name: d.name, isRaw: d.is_raw === 1 };
    if (d.uuid) uuidById.set(d.id, d.uuid);
    if (d.id_item != null) linkByItemId.set(d.id_item, link);
    flagsById.set(d.id, link);
    averages.push({
      uex_commodity_id: d.id,
      commodity_uuid: d.uuid ?? null,
      commodity_name: d.name,
      price_buy_avg: d.price_buy ?? null,
      price_sell_avg: d.price_sell ?? null,
    });
  }
  return { averages, uuidById, linkByItemId, flagsById };
}

/** Fill missing commodity uuids by name against the materials catalog. */
export function resolveCommodityAverages(
  averages: CommodityAvgRow[],
  materials: CatalogMaterial[],
  flagsById: Map<number, UexCommodityLink>,
): CommodityAvgRow[] {
  const byBase = new Map<string, { refined: string | null; raw: string | null }>();
  for (const m of materials) {
    const base = normalizeCommodityName(m.name);
    const slot = byBase.get(base) ?? { refined: null, raw: null };
    if (isRawMaterial(m)) slot.raw ??= m.uuid;
    else slot.refined ??= m.uuid;
    byBase.set(base, slot);
  }
  return averages.map((a) => {
    if (a.commodity_uuid) return a;
    const flags = flagsById.get(a.uex_commodity_id);
    const slot = byBase.get(normalizeCommodityName(a.commodity_name));
    if (!slot) return a;
    const uuid = (flags?.isRaw ?? false)
      ? (slot.raw ?? slot.refined)
      : (slot.refined ?? slot.raw);
    return { ...a, commodity_uuid: uuid };
  });
}

async function batchInsert(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  rows: Array<Array<unknown>>,
): Promise<void> {
  const BATCH = 500;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const params: unknown[] = [];
    const tuples = chunk
      .map((r) => `(${r.map((v) => `$${params.push(v)}`).join(',')})`)
      .join(',');
    await client.query(
      `insert into ${table} (${columns.join(',')}) values ${tuples}`,
      params,
    );
  }
}

export interface PriceSyncCounts {
  market: number;
  terminals: number;
  commodities: number;
}

/**
 * Replace the three latest-price tables in ONE transaction — a failed
 * sync leaves yesterday's prices intact (fail-soft per UEX ToS: their
 * endpoints may change; we must degrade, not wipe).
 */
export async function writePrices(
  pool: pg.Pool,
  market: MarketAvgRow[],
  terminals: TerminalPriceRow[],
  commodities: CommodityAvgRow[],
): Promise<PriceSyncCounts> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('delete from market_price_averages');
    await client.query('delete from terminal_commodity_prices');
    await client.query('delete from commodity_price_averages');
    await batchInsert(
      client,
      'market_price_averages',
      ['uex_item_id', 'item_uuid', 'quality_tier', 'operation', 'listings_count',
        'price_avg', 'price_avg_week', 'price_avg_month', 'currency', 'unit', 'game_version'],
      market.map((r) => [r.uex_item_id, r.item_uuid, r.quality_tier, r.operation,
        r.listings_count, r.price_avg, r.price_avg_week, r.price_avg_month,
        r.currency, r.unit, r.game_version]),
    );
    await batchInsert(
      client,
      'terminal_commodity_prices',
      ['uex_price_id', 'uex_commodity_id', 'commodity_uuid', 'commodity_name',
        'uex_terminal_id', 'terminal_name', 'quality', 'price_buy', 'price_sell',
        'scu_sell_stock'],
      terminals.map((r) => [r.uex_price_id, r.uex_commodity_id, r.commodity_uuid,
        r.commodity_name, r.uex_terminal_id, r.terminal_name, r.quality,
        r.price_buy, r.price_sell, r.scu_sell_stock]),
    );
    await batchInsert(
      client,
      'commodity_price_averages',
      ['uex_commodity_id', 'commodity_uuid', 'commodity_name',
        'price_buy_avg', 'price_sell_avg'],
      commodities.map((r) => [r.uex_commodity_id, r.commodity_uuid,
        r.commodity_name, r.price_buy_avg, r.price_sell_avg]),
    );
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
  return { market: market.length, terminals: terminals.length, commodities: commodities.length };
}
