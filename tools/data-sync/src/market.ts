/**
 * Market listings (feature 024) — the pure layer of the daily market
 * sync. Study: docs/uex-marketplace-history.md.
 *
 * Two UEX feeds per item: marketplace_prices_history (one row per
 * active listing per day — exact quality, patch version; sold-out
 * listings already dropped) and marketplace_listings (the latest
 * ≤100 listings — seller, free text, unit, sold-out flag, expiry).
 * This module maps both, keeps a daily observation trail per listing,
 * classifies every listing (reliable / unclassified / unreliable +
 * reason), profiles sellers for storefront flags, and blends the
 * kept snapshots into ONE patch-aware estimate per (material, exact
 * quality, buy|sell). Nothing here touches the network or the DB.
 *
 * 064: every price is in the good's NATIVE unit — SCU or piece
 * (native-unit.ts). An SCU good runs through 024's rules unchanged; a
 * piece good listed per unit is already priced, a lot is divided by
 * its announced count, and a per-SCU price of a piece good is
 * unpriceable.
 */
import { z } from 'zod';
import type { NativeUnit } from './native-unit.ts';
import { QUALITY_BRACKETS } from './normalize.ts';

/**
 * UEX files commodities under several marketplace categories (36
 * Commodities, 87 gems, …). The commodity category of an ITEM is the
 * one most of its listings sit in; the union of those over the sweep
 * is the commodity category set, and a listing filed outside it is
 * crafted gear riding the material's name.
 */
export function modalCategoryByItem(
  listings: Array<{ uex_item_id: number; id_category: number | null }>,
): Map<number, number> {
  const counts = new Map<number, Map<number, number>>();
  for (const l of listings) {
    if (l.id_category === null) continue;
    const m = counts.get(l.uex_item_id) ?? new Map<number, number>();
    m.set(l.id_category, (m.get(l.id_category) ?? 0) + 1);
    counts.set(l.uex_item_id, m);
  }
  const out = new Map<number, number>();
  for (const [item, m] of counts) {
    let best: [number, number] | null = null;
    for (const [cat, n] of m) if (!best || n > best[1]) best = [cat, n];
    if (best) out.set(item, best[0]);
  }
  return out;
}

/** Seconds → 'YYYY-MM-DD' (UTC). */
export function isoDay(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000,
  );
}

// ---- schemas (tolerant, like uex.ts — UEX may evolve responses) ----

const num = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
  z.number().nullish(),
);
const int01 = z.preprocess((v) => (v === '1' || v === 1 || v === true ? 1 : v === '0' || v === 0 || v === false ? 0 : v), z.number().nullish());

const historySchema = z.object({
  id: z.number(),
  id_item: z.number(),
  id_listing: z.number(),
  operation: z.enum(['buy', 'sell']),
  price: num,
  unit: z.string().nullish(),
  currency: z.string().nullish(),
  quality: num,
  game_version: z.string().nullish(),
  date_added: z.number(),
  star_system_code: z.string().nullish(),
});

const listingSchema = z.object({
  id: z.number(),
  id_item: z.number(),
  id_category: z.number().nullish(),
  operation: z.enum(['buy', 'sell']),
  unit: z.string().nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  price: num,
  price_old: num,
  quality: num,
  is_sold_out: int01,
  availability: z.string().nullish(),
  date_added: z.number().nullish(),
  date_expiration: z.number().nullish(),
  user_username: z.string().nullish(),
});

// ---- rows -------------------------------------------------------------

export interface SnapshotRow {
  uex_history_id: number;
  id_listing: number;
  uex_item_id: number;
  commodity_uuid: string | null;
  operation: 'buy' | 'sell';
  unit: string | null;
  currency: string | null;
  quality: number | null;
  price: number;
  game_version: string | null;
  star_system_code: string | null;
  seen_on: string;
}

/** A listing as fetched today (no sync-derived state yet). */
export interface FetchedListing {
  id_listing: number;
  uex_item_id: number;
  commodity_uuid: string | null;
  id_category: number | null;
  user_username: string | null;
  operation: 'buy' | 'sell';
  unit: string | null;
  title: string;
  description: string | null;
  quality: number | null;
  price: number;
  price_old: number | null;
  is_sold_out: boolean;
  availability: string | null;
  date_added: string | null;
  date_expiration: string | null;
}

export type Reliability = 'reliable' | 'unclassified' | 'unreliable';
export type Reason =
  | 'sold_out'
  | 'storefront'
  | 'cross_tagged'
  | 'unpriceable'
  /** no longer produced (064: a long-lived listing is fine on its own); kept for stored rows */
  | 'placeholder'
  /** 064: a buy order for one whole tier — evidence beside the cells, never inside one */
  | 'tier_bid'
  | 'qty_turnover'
  | 'quick_sale'
  | 'price_cut';

/** A listing with its sync state — what market_listings stores. */
export interface ListingRow extends FetchedListing {
  first_seen: string;
  last_seen: string;
  sold_out_on: string | null;
  qty_scu: number | null;
  /** the SCU case of unit_price; null for a piece good */
  price_per_scu: number | null;
  per_scu_explicit: boolean;
  /** 064: the unit the good is counted in; absent on rows stored before it */
  native_unit?: NativeUnit | null;
  /** 064: announced piece count read from the text */
  qty_pieces?: number | null;
  /** 064: normalised price in the native unit; null = unpriceable */
  unit_price?: number | null;
  reliability: Reliability;
  reason: Reason | null;
}

export interface Observation {
  id_listing: number;
  seen_on: string;
  price: number;
  qty_scu: number | null;
  qty_pieces?: number | null;
  is_sold_out: boolean;
}

export interface SellerRow {
  user_username: string;
  first_seen: string;
  last_seen: string;
  items: number;
  listings: number;
  live_listings: number;
  sold_out_share: number;
  lot_priced_share: number;
  patch_spanning: number;
  /** 064: live listings at one price from before the patch start until now */
  stale_listings: number;
  flagged_auto: boolean;
  flagged_manual: boolean | null;
  note: string | null;
}

export interface DailyStatRow {
  commodity_uuid: string;
  quality: number;
  operation: 'buy' | 'sell';
  seen_on: string;
  game_version: string | null;
  median: number;
  p25: number;
  p75: number;
  price_min: number;
  price_max: number;
  n_reliable: number;
  n_unclassified: number;
  n_excluded: number;
  /** 064: the unit the figures are in; absent = scu (rows from before it) */
  unit?: NativeUnit;
}

export interface EstimateRow {
  commodity_uuid: string;
  quality: number;
  operation: 'buy' | 'sell';
  /** 064: the unit of every price on the row */
  unit: NativeUnit;
  /** the estimate, in `unit` */
  unit_price: number;
  /** mirror of unit_price until every reader has moved (064 rollout) */
  price_per_scu: number;
  blend_window: 'week' | 'month' | 'previous_patch' | 'benchmark';
  game_version: string | null;
  n_reliable: number;
  n_unclassified: number;
  n_storefront: number;
  n_sold_out: number;
  n_excluded: number;
  spread: number | null;
  unreliable: boolean;
  reason: string | null;
  /** long-term benchmark (024b): weighted median of our own daily medians, all patches */
  benchmark: number | null;
  benchmark_days: number;
  benchmark_patches: number;
  /** distinct listings ever seen for the cell */
  lifetime_listings: number;
}

/** 064: a standing buy order for one tier of one good. */
export interface TierBidRow {
  id_listing: number;
  commodity_uuid: string;
  tier: number;
  quality_min: number;
  quality_max: number;
  price: number;
  unit: NativeUnit;
  first_seen: string;
  last_seen: string;
}

// ---- mapping ------------------------------------------------------------

export function mapHistoryRows(
  data: unknown[],
  commodityUuidByItem: Map<number, string>,
): SnapshotRow[] {
  const rows: SnapshotRow[] = [];
  for (const raw of data) {
    const p = historySchema.safeParse(raw);
    if (!p.success || p.data.price == null) continue;
    const d = p.data;
    const price = p.data.price;
    rows.push({
      uex_history_id: d.id,
      id_listing: d.id_listing,
      uex_item_id: d.id_item,
      commodity_uuid: commodityUuidByItem.get(d.id_item) ?? null,
      operation: d.operation,
      unit: d.unit ?? null,
      currency: d.currency ?? null,
      quality: d.quality ?? null,
      price,
      game_version: d.game_version ?? null,
      star_system_code: d.star_system_code ?? null,
      seen_on: isoDay(d.date_added),
    });
  }
  return rows;
}

export function mapListingRows(
  data: unknown[],
  commodityUuidByItem: Map<number, string>,
): FetchedListing[] {
  const rows: FetchedListing[] = [];
  for (const raw of data) {
    const p = listingSchema.safeParse(raw);
    if (!p.success || p.data.price == null) continue;
    const d = p.data;
    const price = p.data.price;
    rows.push({
      id_listing: d.id,
      uex_item_id: d.id_item,
      commodity_uuid: commodityUuidByItem.get(d.id_item) ?? null,
      id_category: d.id_category ?? null,
      user_username: d.user_username ?? null,
      operation: d.operation,
      unit: d.unit ?? null,
      title: d.title ?? '',
      description: d.description ?? null,
      quality: d.quality ?? null,
      price,
      price_old: d.price_old ?? null,
      is_sold_out: d.is_sold_out === 1,
      availability: d.availability ?? null,
      date_added: d.date_added ? new Date(d.date_added * 1000).toISOString() : null,
      date_expiration: d.date_expiration
        ? new Date(d.date_expiration * 1000).toISOString()
        : null,
    });
  }
  return rows;
}

// ---- free-text heuristics -------------------------------------------

const SCU_UNITS = new Set(['scu', 'cscu']);

export function isScuUnit(unit: string | null): boolean {
  return unit !== null && SCU_UNITS.has(unit.toLowerCase());
}

/**
 * UEX only has an integer quantity on site, so the fractional SCU of
 * a box lives in the free text ("0.655 SCU 970Q Iron 7 million").
 * First SCU figure wins; comma decimals are common ("1,7 SCU").
 * "per scu" / "/scu" / "m per scu" says the price already is per SCU.
 */
export function parseQuantityScu(
  title: string,
  description: string | null,
): { qty: number | null; perScu: boolean } {
  const text = `${title}\n${description ?? ''}`.toLowerCase();
  const perScu = /(?:per|\/|a)\s*scu\b/.test(text);
  const m = /(\d+(?:[.,]\d+)?)\s*scus?\b/.exec(text);
  if (!m) return { qty: null, perScu };
  const qty = Number(m[1].replace(',', '.'));
  return { qty: Number.isFinite(qty) && qty > 0 ? qty : null, perScu };
}

/** UEX units that announce a lot of unknown size: the count is in the text. */
const LOT_UNITS = new Set(['pack', 'box', 'crate', 'stack', 'set']);
/** UEX units that ARE a count. */
const FIXED_LOT_UNITS = new Map([['pair', 2], ['hundred', 100], ['thousand', 1000]]);

/**
 * The announced piece count of a listing (064): "x33", "33x", "33
 * units|pcs|pieces|gems|stones", "pack|stack|set|box|crate|lot of 33".
 * First figure wins. Quality figures ("957q") and prices ("500k")
 * are not counts.
 */
export function parsePieceCount(title: string, description: string | null): number | null {
  const text = `${title}\n${description ?? ''}`.toLowerCase();
  const patterns = [
    /(?:pack|stack|set|box|crate|lot|bundle)s?\s+of\s+(\d{1,5})\b(?!\s*(?:q\b|k\b|m\b|scu))/,
    /(?:^|[^a-z0-9.,])x\s?(\d{1,5})\b(?!\s*(?:q\b|k\b|m\b|scu))/,
    /(?:^|[^a-z0-9.,])(\d{1,5})\s?x(?![a-z0-9])/,
    /(?:^|[^a-z0-9.,])(\d{1,5})\s*(?:units?|pcs|pieces?|gems?|stones?)\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return null;
}

/**
 * The per-piece price of a piece good's listing (064), or null when
 * there is no honest one:
 * - listed per `unit` (UEX's default) → the price is the price; a
 *   count in the text is stock on hand, never a divisor;
 * - listed as a lot → price ÷ the announced count; no count, no price;
 * - listed per SCU (the unit, or "per scu" in the text) → null.
 */
export function pieceUnitPrice(
  unit: string | null,
  price: number,
  pieces: number | null,
  perScuText: boolean,
): number | null {
  const u = (unit ?? 'unit').toLowerCase();
  if (SCU_UNITS.has(u) || perScuText) return null;
  if (u === 'unit') return price;
  const fixed = FIXED_LOT_UNITS.get(u);
  if (fixed !== undefined) return price / fixed;
  if (LOT_UNITS.has(u)) return pieces !== null ? price / pieces : null;
  return null;
}

/**
 * A quality RANGE stated in the text ("800q-899q", "q800 to q899",
 * "500–700"). A bare quality is not a range. Figures followed by a
 * money or cargo unit are not qualities.
 */
export function parseQualityRange(
  title: string,
  description: string | null,
): { min: number; max: number } | null {
  const text = `${title}\n${description ?? ''}`.toLowerCase();
  const re = /(?:^|[^0-9.,])q?\s?(\d{3,4})\s?q?\s*(?:-|–|—|~|to)\s*q?\s?(\d{3,4})(?![0-9.,])\s?(?!k\b|m\b|mil|scu|auec|uec)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const lo = Number(m[1]);
    const hi = Number(m[2]);
    if (lo >= 100 && hi <= 1000 && lo < hi) return { min: lo, max: hi };
  }
  return null;
}

/** The in-game tier (0–7) a whole range lies in, or null across tiers. */
export function tierOfRange(range: { min: number; max: number }): number | null {
  const i = QUALITY_BRACKETS.findIndex(([lo, hi]) => range.min >= lo && range.max <= hi);
  return i >= 0 ? i : null;
}

const STOPWORDS = new Set([
  'wts', 'wtb', 'wtt', 'wtr', 'q', 'ql', 'quality', 'qualite', 'scu', 'scus',
  'cscu', 'stock', 'available', 'avail', 'total', 'per', 'each', 'mil', 'mill',
  'million', 'm', 'k', 'auec', 'uec', 'box', 'boxes', 'crate', 'crates', 'lot',
  'lots', 'payment', 'upfront', 'up', 'front', 'negotiable', 'price', 'in', 'of',
  'for', 'and', 'or', 'the', 'a', 'an', 'x', 'refined', 'raw', 'ore', 'sell',
  'selling', 'buy', 'buying', 'various', 'weight', 'multiple', 'units', 'unit',
  'pack', 'package', 'full', 'online', 'dm', 'me', 'pm', 'cheap', 'fast',
  'delivery', 'pickup', 'ready', 'stanton', 'pyro', 'nyx', 'high', 'grade',
  'finest', 'pre', 'patch', 'sale', 'grab', 'it', 'while', 'you', 'can', 'now',
]);

const EQUIPMENT_WORDS = new Set([
  'armor', 'armour', 'set', 'sets', 'helmet', 'helm', 'torso', 'arms', 'legs',
  'backpack', 'undersuit', 'weapon', 'rifle', 'pistol', 'smg', 'lmg', 'sniper',
  'shotgun', 'knife', 'blade', 'crafted', 'craft', 'blueprint', 'bp', 'tool',
  'multitool', 'tractor', 'beam', 'gadget', 'module', 'component', 'cooler',
  'shield', 'generator', 'quantum', 'drive', 'ship', 'vehicle', 'edition',
  'skin', 'paint', 'livery', 'jacket', 'boots', 'gloves', 'shirt', 'pants',
  'mag', 'magazine', 'attachment', 'scope', 'sight',
]);

/** Quote every RegExp metacharacter so `s` matches itself and nothing else. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Crafted gear riding a material's name ("Geist Armor ASD Edition Set
 * 853 Taranite"). Strip numbers and units, the material name, and
 * marketplace jargon; what remains should be nothing. More than two
 * residual words, or any equipment word, flags the listing. The
 * stopword pass is what keeps chatty honest titles ("WTS iron 970Q |
 * 2 SCU in Stock") off the list.
 */
export function titleLooksCrossTagged(
  title: string,
  materialName: string | null,
): boolean {
  let t = title.toLowerCase();
  if (materialName) {
    for (const part of materialName.toLowerCase().split(/[\s()/-]+/)) {
      // catalog names are data: a metacharacter in one must match
      // literally, never turn into a pattern (or a RegExp SyntaxError)
      if (part.length > 2) t = t.replace(new RegExp(`\\b${escapeRegExp(part)}\\b`, 'g'), ' ');
    }
  }
  t = t.replace(/\d+(?:[.,]\d+)?\s*(?:scus?|cscu|q|ql|%|k|m|mil|mill|million)?\b/g, ' ');
  const words = t.replace(/[^a-z]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const residue = words.filter((w) => !STOPWORDS.has(w));
  if (residue.some((w) => EQUIPMENT_WORDS.has(w))) return true;
  return residue.length > 2;
}

// ---- classification ----------------------------------------------------

export const QUICK_SALE_DAYS = 7;
export const SANITY_BAND: readonly [number, number] = [0.25, 4];
/** scu-priced rows get a wide band: 60× the bracket is a joke ask, 3× may be q1000 */
export const SCU_SANITY_BAND: readonly [number, number] = [0.1, 10];

export interface PatchInfo {
  /** newest LIVE version ("4.9") and the day it rolled out */
  current: { version: string; start: string } | null;
  previous: { version: string; start: string } | null;
  /** every known patch, oldest first */
  all: Array<{ version: string; start: string }>;
}

export function patchInfoFrom(
  puVersions: Array<{ version: string; seen_at: string }>,
): PatchInfo {
  const sorted = [...puVersions].sort((a, b) => a.seen_at.localeCompare(b.seen_at));
  const all = sorted.map((v) => ({ version: v.version, start: v.seen_at.slice(0, 10) }));
  return {
    current: all.at(-1) ?? null,
    previous: all.at(-2) ?? null,
    all,
  };
}

export interface ClassifyContext {
  today: string;
  flaggedSellers: Set<string>;
  /** reference price in the good's native unit for the (item, UEX
   * bracket) — the directly-priced median, else the bracket average */
  referencePerScu: (uexItemId: number, quality: number | null) => number | null;
  /** 064: the unit each good is counted in; a good not in the map is SCU */
  nativeUnitByUuid?: Map<string, NativeUnit>;
  materialNameByUuid: Map<string, string>;
  /** every category that is modal for some item — equipment categories never are */
  commodityCategories: Set<number>;
  patch: PatchInfo;
  /** true when the listing was NOT returned by today's pull */
  gone: boolean;
}

export interface Classification {
  reliability: Reliability;
  reason: Reason | null;
  qty_scu: number | null;
  price_per_scu: number | null;
  per_scu_explicit: boolean;
  native_unit: NativeUnit;
  qty_pieces: number | null;
  unit_price: number | null;
}

/** observations before and after the current patch start at one price */
function spansPatch(obs: Observation[], patch: PatchInfo): boolean {
  if (!patch.current) return false;
  const start = patch.current.start;
  const before = obs.filter((o) => o.seen_on < start);
  const after = obs.filter((o) => o.seen_on >= start);
  return (
    before.length > 0 &&
    after.length > 0 &&
    before.every((o) => o.price === after[0].price) &&
    after.every((o) => o.price === after[0].price)
  );
}

/**
 * The filter order from the study, §3f: sold-out → storefront →
 * cross-tag → unit normalisation + sanity band → placeholder →
 * reliable signals → unclassified. `obs` is the listing's trail,
 * oldest first, including today's.
 */
export function classifyListing(
  l: FetchedListing & { first_seen: string; sold_out_on: string | null },
  obs: Observation[],
  ctx: ClassifyContext,
): Classification {
  const { qty, perScu } = parseQuantityScu(l.title, l.description);
  const native: NativeUnit =
    (l.commodity_uuid ? ctx.nativeUnitByUuid?.get(l.commodity_uuid) : undefined) ?? 'scu';
  const piece = native === 'piece';
  const pieces = piece ? parsePieceCount(l.title, l.description) : null;
  const base = { qty_scu: qty, per_scu_explicit: perScu, native_unit: native, qty_pieces: pieces };
  const out = (
    reliability: Reliability,
    reason: Reason | null,
    unit_price: number | null,
  ): Classification => ({
    reliability,
    reason,
    unit_price,
    price_per_scu: piece ? null : unit_price,
    ...base,
  });

  // native-unit normalisation (computed first; exclusion reasons win below)
  let perScuPrice: number | null = null;
  if (piece) {
    perScuPrice = pieceUnitPrice(l.unit, l.price, pieces, perScu);
  } else if (isScuUnit(l.unit)) {
    perScuPrice = l.unit!.toLowerCase() === 'cscu' ? l.price * 100 : l.price;
  } else if (perScu) {
    perScuPrice = l.price;
  } else if (qty !== null) {
    perScuPrice = l.price / qty;
  }
  const ref = ctx.referencePerScu(l.uex_item_id, l.quality);
  // 064: a piece good listed per `unit` meets no band at all. Nothing
  // was converted, a gem's price climbs several times over inside one
  // UEX bracket (q957 against q1000), and the cell's median already
  // sheds an outlier wherever there is more than one listing; a lone
  // listing shows as it is, under the thin glyph.
  const unbanded = piece && (l.unit ?? 'unit').toLowerCase() === 'unit';
  const outOfBand =
    !unbanded &&
    perScuPrice !== null &&
    ref !== null &&
    (perScuPrice < ref * SANITY_BAND[0] || perScuPrice > ref * SANITY_BAND[1]);

  if (l.is_sold_out || l.sold_out_on) return out('unreliable', 'sold_out', perScuPrice);
  if (l.user_username && ctx.flaggedSellers.has(l.user_username)) {
    return out('unreliable', 'storefront', perScuPrice);
  }
  if (
    l.id_category !== null &&
    ctx.commodityCategories.size > 0 &&
    !ctx.commodityCategories.has(l.id_category)
  ) {
    return out('unreliable', 'cross_tagged', perScuPrice);
  }
  const materialName = l.commodity_uuid
    ? (ctx.materialNameByUuid.get(l.commodity_uuid) ?? null)
    : null;
  if (titleLooksCrossTagged(l.title, materialName)) {
    return out('unreliable', 'cross_tagged', perScuPrice);
  }
  if (perScuPrice === null || perScuPrice <= 0) return out('unreliable', 'unpriceable', null);
  // lot rows outside the band are unpriceable; scu rows keep their price
  // but lose any reliability bonus (handled below)
  // a lot divided by its count keeps the narrow band (the division is
  // where the mistakes are); cargo priced per SCU the wide one
  const direct = !piece && isScuUnit(l.unit);
  if (!direct && outOfBand) return out('unreliable', 'unpriceable', null);
  if (
    direct &&
    ref !== null &&
    (perScuPrice < ref * SCU_SANITY_BAND[0] || perScuPrice > ref * SCU_SANITY_BAND[1])
  ) {
    return out('unreliable', 'unpriceable', null);
  }

  // 064: a buy order for one whole tier is a standing bid for the
  // tier, not a price for the exact quality UEX files it under
  if (l.operation === 'buy') {
    const range = parseQualityRange(l.title, l.description);
    if (range && tierOfRange(range) !== null) return out('unreliable', 'tier_bid', perScuPrice);
  }

  // 064: a long-lived listing is fine on its own — a slow-moving good
  // at a fair price sits for weeks. Neither a patch-spanning nor a
  // flat listing is excluded here; staleness counts only toward its
  // seller's storefront verdict (profileSellers).

  if (!outOfBand) {
    const age = daysBetween(l.first_seen, ctx.today);
    if (ctx.gone && age <= QUICK_SALE_DAYS) return out('reliable', 'quick_sale', perScuPrice);
    const qtys = obs
      .map((o) => (piece ? (o.qty_pieces ?? null) : o.qty_scu))
      .filter((q): q is number => q !== null);
    if (qtys.length > 1 && qtys.some((q) => q !== qtys[0])) {
      return out('reliable', 'qty_turnover', perScuPrice);
    }
    const last = obs.at(-1);
    const prevDifferent = [...obs].reverse().find((o) => o.price !== last?.price);
    if (last && prevDifferent && last.price < prevDifferent.price) {
      return out('reliable', 'price_cut', perScuPrice);
    }
  }
  return out('unclassified', null, perScuPrice);
}

// ---- sellers ------------------------------------------------------------

export const STOREFRONT_MIN_LISTINGS = 10;
export const STOREFRONT_SOLD_OUT_SHARE = 0.9;
/** 064: an account is ousted when stale listings are a large part of
 * what it lists — at least this many, and at least this share */
export const STOREFRONT_MIN_STALE = 10;
export const STOREFRONT_STALE_SHARE = 1 / 3;

export interface SellerOverrides {
  allow: string[];
  deny: string[];
}

/**
 * Per-handle profile over every listing we know, with the storefront
 * verdict (loosened by 064): stale listings — still listed, at one
 * price from before the patch start until now — that are a large
 * part of what the account lists, or a bulk sold-out habit. Breadth
 * (items, listings) is recorded and flags nobody: quality
 * segregation alone gives an ordinary miner ten listings. The
 * curated list wins either way (flagged_manual).
 */
export function profileSellers(
  listings: Array<FetchedListing & { first_seen: string; last_seen: string }>,
  observationsByListing: Map<number, Observation[]>,
  patch: PatchInfo,
  overrides: SellerOverrides,
  today: string,
): SellerRow[] {
  const byUser = new Map<string, typeof listings>();
  for (const l of listings) {
    if (!l.user_username) continue;
    const arr = byUser.get(l.user_username) ?? [];
    arr.push(l);
    byUser.set(l.user_username, arr);
  }
  const allow = new Set(overrides.allow.map((s) => s.toLowerCase()));
  const deny = new Set(overrides.deny.map((s) => s.toLowerCase()));
  const rows: SellerRow[] = [];
  for (const [user, ls] of byUser) {
    const items = new Set(ls.map((l) => l.uex_item_id)).size;
    const live = ls.filter(
      (l) => !l.is_sold_out && (!l.date_expiration || l.date_expiration.slice(0, 10) >= today),
    ).length;
    const soldOut = ls.filter((l) => l.is_sold_out).length;
    const lot = ls.filter((l) => !isScuUnit(l.unit)).length;
    const spanning = ls.filter((l) =>
      spansPatch(observationsByListing.get(l.id_listing) ?? [], patch),
    ).length;
    const stale = ls.filter(
      (l) =>
        !l.is_sold_out &&
        l.last_seen >= today &&
        spansPatch(observationsByListing.get(l.id_listing) ?? [], patch),
    ).length;
    const soldOutShare = ls.length ? soldOut / ls.length : 0;
    const flaggedAuto =
      (stale >= STOREFRONT_MIN_STALE && stale >= ls.length * STOREFRONT_STALE_SHARE) ||
      (ls.length >= STOREFRONT_MIN_LISTINGS && soldOutShare >= STOREFRONT_SOLD_OUT_SHARE);
    const key = user.toLowerCase();
    const manual = deny.has(key) ? true : allow.has(key) ? false : null;
    rows.push({
      user_username: user,
      first_seen: ls.map((l) => l.first_seen).sort()[0],
      last_seen: ls.map((l) => l.last_seen).sort().at(-1)!,
      items,
      listings: ls.length,
      live_listings: live,
      sold_out_share: Math.round(soldOutShare * 1000) / 1000,
      lot_priced_share: ls.length ? Math.round((lot / ls.length) * 1000) / 1000 : 0,
      patch_spanning: spanning,
      stale_listings: stale,
      flagged_auto: flaggedAuto,
      flagged_manual: manual,
      note: null,
    });
  }
  return rows.sort((a, b) => a.user_username.localeCompare(b.user_username));
}

export function isFlagged(s: SellerRow): boolean {
  return s.flagged_manual ?? s.flagged_auto;
}

// ---- statistics ------------------------------------------------------------

export const CLASS_WEIGHT: Record<Reliability, number> = {
  reliable: 2.5,
  unclassified: 1,
  unreliable: 0,
};

export interface PricePoint {
  id_listing: number;
  seen_on: string;
  game_version: string | null;
  /** in the good's native unit */
  unit_price: number;
  reliability: Reliability;
  reason: Reason | null;
  weight: number;
}

/** weighted quantile over positive-weight points */
export function weightedQuantile(points: Array<{ v: number; w: number }>, q: number): number {
  const sorted = points.filter((p) => p.w > 0).sort((a, b) => a.v - b.v);
  const total = sorted.reduce((s, p) => s + p.w, 0);
  if (total === 0) return NaN;
  let acc = 0;
  for (const p of sorted) {
    acc += p.w;
    if (acc / total >= q) return p.v;
  }
  return sorted.at(-1)!.v;
}

/**
 * Turn a snapshot into a price point using its listing's verdict.
 * Snapshots older than the listings feed's 100-row cap have no
 * listing: they count as unclassified and price only when scu-priced.
 */
export type ReferencePerScu = (uexItemId: number, quality: number | null) => number | null;
const NO_REFERENCE: ReferencePerScu = () => null;
/** 064: the unit a good is counted in, by commodity uuid */
export type UnitOf = (commodityUuid: string | null) => NativeUnit;
const ALL_SCU: UnitOf = () => 'scu';

export function unitOfFrom(map: Map<string, NativeUnit> | undefined): UnitOf {
  return (uuid) => (uuid ? map?.get(uuid) : undefined) ?? 'scu';
}

export function snapshotPoint(
  s: SnapshotRow,
  listing: ListingRow | undefined,
  referencePerScu: ReferencePerScu = NO_REFERENCE,
  unitOf: UnitOf = ALL_SCU,
): PricePoint | null {
  if (s.quality === null || s.quality <= 1) return null; // q0/q1 garbage
  const piece = unitOf(s.commodity_uuid) === 'piece';
  let reliability: Reliability = 'unclassified';
  let reason: Reason | null = null;
  let price: number | null = null;
  if (listing) {
    reliability = listing.reliability;
    reason = listing.reason;
    // the sold-out cut-off: pre-flip days keep counting
    if (reason === 'sold_out' && listing.sold_out_on && s.seen_on < listing.sold_out_on) {
      // a flip within days of first sight is the conversion proxy
      const quick = daysBetween(listing.first_seen, listing.sold_out_on) <= QUICK_SALE_DAYS;
      reliability = quick ? 'reliable' : 'unclassified';
      reason = quick ? 'quick_sale' : null;
    }
    if (piece) {
      price = pieceUnitPrice(
        s.unit,
        s.price,
        listing.qty_pieces ?? parsePieceCount(listing.title, listing.description),
        listing.per_scu_explicit,
      );
    } else if (isScuUnit(s.unit)) {
      price = s.unit!.toLowerCase() === 'cscu' ? s.price * 100 : s.price;
    } else if (listing.per_scu_explicit) {
      price = s.price;
    } else if (listing.qty_scu !== null) {
      price = s.price / listing.qty_scu;
    }
    if (reliability !== 'unreliable' && price === null) {
      reliability = 'unreliable';
      reason = 'unpriceable';
    }
  } else if (piece) {
    // an orphan of a piece good prices only when listed per unit: a
    // lot's count went with its listing
    price = (s.unit ?? 'unit').toLowerCase() === 'unit' ? s.price : null;
    if (price === null) {
      reliability = 'unreliable';
      reason = 'unpriceable';
    }
  } else if (isScuUnit(s.unit)) {
    price = s.unit!.toLowerCase() === 'cscu' ? s.price * 100 : s.price;
  } else {
    reliability = 'unreliable';
    reason = 'unpriceable';
  }
  if (price === null || price <= 0) {
    if (reliability !== 'unreliable') return null;
    price = s.price;
  }
  // orphan snapshots (listing older than the feed's cap) never met the
  // classifier's band — a "10M per cSCU" mislabel would become 1B/SCU
  if (!listing && reliability !== 'unreliable') {
    const ref = referencePerScu(s.uex_item_id, s.quality);
    // (a piece good's orphan is priced only when listed per unit, and
    // per unit there is no band)
    const band = SCU_SANITY_BAND;
    if (!piece && ref !== null && (price < ref * band[0] || price > ref * band[1])) {
      reliability = 'unreliable';
      reason = 'unpriceable';
    }
  }
  return {
    id_listing: s.id_listing,
    seen_on: s.seen_on,
    game_version: s.game_version,
    unit_price: price,
    reliability,
    reason,
    weight: CLASS_WEIGHT[reliability],
  };
}

function key(uuid: string, quality: number, op: string): string {
  return `${uuid}|${quality}|${op}`;
}

/** per cell key, later rows for the same day replace earlier ones */
export function groupDailyStats(rows: DailyStatRow[]): Map<string, DailyStatRow[]> {
  const byKeyDay = new Map<string, DailyStatRow>();
  for (const r of rows) {
    byKeyDay.set(`${key(r.commodity_uuid, r.quality, r.operation)}|${r.seen_on}`, r);
  }
  const out = new Map<string, DailyStatRow[]>();
  for (const r of byKeyDay.values()) {
    const k = key(r.commodity_uuid, r.quality, r.operation);
    const arr = out.get(k) ?? [];
    arr.push(r);
    out.set(k, arr);
  }
  return out;
}

/** per (material, quality, op, day) after the rules */
export function dailyStats(
  snapshots: SnapshotRow[],
  listingById: Map<number, ListingRow>,
  referencePerScu: ReferencePerScu = NO_REFERENCE,
  unitOf: UnitOf = ALL_SCU,
): DailyStatRow[] {
  const groups = new Map<string, { head: SnapshotRow; pts: PricePoint[] }>();
  for (const s of snapshots) {
    if (!s.commodity_uuid || s.quality === null) continue;
    const pt = snapshotPoint(s, listingById.get(s.id_listing), referencePerScu, unitOf);
    if (!pt) continue;
    const k = `${key(s.commodity_uuid, s.quality, s.operation)}|${s.seen_on}`;
    const g = groups.get(k) ?? { head: s, pts: [] };
    g.pts.push(pt);
    groups.set(k, g);
  }
  const rows: DailyStatRow[] = [];
  for (const { head, pts } of groups.values()) {
    const kept = pts.filter((p) => p.weight > 0).map((p) => ({ v: p.unit_price, w: p.weight }));
    if (kept.length === 0) continue;
    rows.push({
      commodity_uuid: head.commodity_uuid!,
      quality: head.quality!,
      operation: head.operation,
      seen_on: head.seen_on,
      game_version: head.game_version,
      median: weightedQuantile(kept, 0.5),
      p25: weightedQuantile(kept, 0.25),
      p75: weightedQuantile(kept, 0.75),
      price_min: Math.min(...kept.map((p) => p.v)),
      price_max: Math.max(...kept.map((p) => p.v)),
      n_reliable: pts.filter((p) => p.reliability === 'reliable').length,
      n_unclassified: pts.filter((p) => p.reliability === 'unclassified').length,
      n_excluded: pts.filter((p) => p.reliability === 'unreliable').length,
      unit: unitOf(head.commodity_uuid),
    });
  }
  return rows.sort((a, b) =>
    `${a.commodity_uuid}${a.quality}${a.operation}${a.seen_on}`.localeCompare(
      `${b.commodity_uuid}${b.quality}${b.operation}${b.seen_on}`,
    ),
  );
}

export const ESTIMATE_MIN_LISTINGS = 3;
export const ESTIMATE_MAX_SPREAD = 0.6;

// ---- long-term benchmark (024b) ----------------------------------------

export const BENCHMARK_MIN_DAYS = 3;
/** current patch, previous patch, anything older */
export const BENCHMARK_PATCH_WEIGHTS: readonly [number, number, number] = [1, 0.8, 0.6];
/** a window this far off the benchmark means demand moved — the live side wins */
export const BENCHMARK_DIVERGENCE = 0.5;

export interface Benchmark {
  price: number;
  days: number;
  patches: number;
  spread: number | null;
}

/**
 * Our own daily medians across EVERY patch, weighted by the evidence
 * behind each day and by patch age; each finished patch's last week
 * is dropped (the end-of-patch dump says nothing about the next
 * patch). Exotic qualities are thin in any single month by design —
 * this is what lets q970/q1000 cells stand on years, not weeks.
 */
export function benchmark(stats: DailyStatRow[], patch: PatchInfo): Benchmark | null {
  const index = new Map(patch.all.map((p, i) => [p.version, i]));
  const last = patch.all.length - 1;
  const cutoffByIndex = patch.all.map((_, i) =>
    i < last ? addDays(patch.all[i + 1].start, -QUICK_SALE_DAYS) : null,
  );
  const pts: Array<{ v: number; w: number }> = [];
  const days = new Set<string>();
  const patches = new Set<string>();
  for (const d of stats) {
    const i = d.game_version === null ? last : (index.get(d.game_version) ?? -1);
    if (i < 0) continue; // a version pu_versions never saw — skip rather than guess
    const cutoff = cutoffByIndex[i];
    if (cutoff !== null && d.seen_on >= cutoff) continue;
    const age = last - i;
    const patchWeight = BENCHMARK_PATCH_WEIGHTS[Math.min(age, 2)];
    const evidence = d.n_reliable * CLASS_WEIGHT.reliable + d.n_unclassified;
    if (evidence <= 0) continue;
    pts.push({ v: d.median, w: evidence * patchWeight });
    days.add(d.seen_on);
    patches.add(d.game_version ?? patch.current?.version ?? '?');
  }
  if (days.size < BENCHMARK_MIN_DAYS) return null;
  const median = weightedQuantile(pts, 0.5);
  const p25 = weightedQuantile(pts, 0.25);
  const p75 = weightedQuantile(pts, 0.75);
  return {
    price: Math.round(median),
    days: days.size,
    patches: patches.size,
    spread: median > 0 ? Math.round(((p75 - p25) / median) * 1000) / 1000 : null,
  };
}

/**
 * The patch-aware blend (study §4): last 7 days of the current patch
 * weigh double inside the current patch's 30-day window; with nothing
 * from this patch, the PREVIOUS patch's FIRST week stands in — never
 * its last (end-of-patch dumping says nothing about the next patch).
 * Reliability = enough distinct listings, a tight spread, and this
 * patch's own data.
 */
export function estimate(
  snapshots: SnapshotRow[],
  listingById: Map<number, ListingRow>,
  patch: PatchInfo,
  today: string,
  history: {
    /** persisted daily stats per cell key (`uuid|quality|op`) */
    dailyStats: Map<string, DailyStatRow[]>;
    /** distinct listings ever seen per cell key */
    lifetimeListings: Map<string, number>;
  } = { dailyStats: new Map(), lifetimeListings: new Map() },
  referencePerScu: ReferencePerScu = NO_REFERENCE,
  unitOf: UnitOf = ALL_SCU,
): EstimateRow[] {
  const groups = new Map<string, { head: SnapshotRow; pts: PricePoint[] }>();
  for (const s of snapshots) {
    if (!s.commodity_uuid || s.quality === null) continue;
    const pt = snapshotPoint(s, listingById.get(s.id_listing), referencePerScu, unitOf);
    if (!pt) continue;
    const k = key(s.commodity_uuid, s.quality, s.operation);
    const g = groups.get(k) ?? { head: s, pts: [] };
    g.pts.push(pt);
    groups.set(k, g);
  }
  const weekStart = addDays(today, -QUICK_SALE_DAYS);
  const monthStart = addDays(today, -30);
  const inCurrent = (p: PricePoint): boolean =>
    !patch.current ||
    p.game_version === null ||
    p.game_version === patch.current.version;
  // cells with history but no snapshot in the loaded window still get a
  // benchmark-only estimate
  for (const k of history.dailyStats.keys()) {
    if (groups.has(k)) continue;
    const [uuid, q, op] = k.split('|');
    groups.set(k, {
      head: {
        uex_history_id: 0, id_listing: 0, uex_item_id: 0, commodity_uuid: uuid,
        operation: op as 'buy' | 'sell', unit: 'scu', currency: null, quality: Number(q),
        price: 0, game_version: null, star_system_code: null, seen_on: today,
      },
      pts: [],
    });
  }
  const rows: EstimateRow[] = [];
  for (const [k, { head, pts }] of groups) {
    const kept = pts.filter((p) => p.weight > 0);
    const month = kept.filter((p) => inCurrent(p) && p.seen_on > monthStart);
    const week = month.filter((p) => p.seen_on > weekStart);
    const unit = unitOf(head.commodity_uuid);
    // days written in another unit (a piece good's per-SCU days from
    // before 064, until the history is recomputed) say nothing here
    const bench = benchmark(
      (history.dailyStats.get(k) ?? []).filter((d) => (d.unit ?? 'scu') === unit),
      patch,
    );
    const lifetime = Math.max(
      history.lifetimeListings.get(k) ?? 0,
      new Set(kept.map((p) => p.id_listing)).size,
    );
    let window: EstimateRow['blend_window'];
    let pool: Array<{ v: number; w: number; id: number }>;
    let version: string | null = patch.current?.version ?? head.game_version;
    const windowListings = new Set(month.map((p) => p.id_listing)).size;
    const benchReasons: string[] = [];
    if (month.length > 0 && windowListings >= ESTIMATE_MIN_LISTINGS) {
      window = week.length > 0 ? 'week' : 'month';
      pool = month.map((p) => ({
        v: p.unit_price,
        w: p.weight * (p.seen_on > weekStart ? 2 : 1),
        id: p.id_listing,
      }));
    } else if (bench && month.length > 0) {
      const live = month.map((p) => ({
        v: p.unit_price,
        w: p.weight * (p.seen_on > weekStart ? 2 : 1),
        id: p.id_listing,
      }));
      const liveMedian = weightedQuantile(live, 0.5);
      const diverging =
        windowListings >= 2 &&
        Math.abs(liveMedian - bench.price) / bench.price > BENCHMARK_DIVERGENCE;
      if (diverging) {
        // demand moved (Titanium-for-Wikelo): the live market wins outright
        window = week.length > 0 ? 'week' : 'month';
        pool = live;
        benchReasons.push('diverging from long-term');
      } else {
        window = 'benchmark';
        pool = [
          ...live,
          { v: bench.price, w: CLASS_WEIGHT.reliable * (ESTIMATE_MIN_LISTINGS - windowListings), id: 0 },
        ];
        benchReasons.push(
          `benchmark-led · ${windowListings} listing${windowListings === 1 ? '' : 's'} this patch, ${lifetime} lifetime · ${bench.days} day${bench.days === 1 ? '' : 's'} / ${bench.patches} patch${bench.patches === 1 ? '' : 'es'}`,
        );
      }
    } else if (bench) {
      window = 'benchmark';
      pool = [{ v: bench.price, w: 1, id: 0 }];
      benchReasons.push(
        `benchmark only · ${lifetime} lifetime listing${lifetime === 1 ? '' : 's'} · ${bench.days} day${bench.days === 1 ? '' : 's'} / ${bench.patches} patch${bench.patches === 1 ? '' : 'es'}`,
      );
    } else if (month.length > 0) {
      window = week.length > 0 ? 'week' : 'month';
      pool = month.map((p) => ({
        v: p.unit_price,
        w: p.weight * (p.seen_on > weekStart ? 2 : 1),
        id: p.id_listing,
      }));
    } else if (patch.previous) {
      const prevWeekEnd = addDays(patch.previous.start, QUICK_SALE_DAYS);
      const prev = kept.filter(
        (p) => p.game_version === patch.previous!.version && p.seen_on < prevWeekEnd,
      );
      if (prev.length === 0) continue;
      window = 'previous_patch';
      version = patch.previous.version;
      pool = prev.map((p) => ({ v: p.unit_price, w: p.weight, id: p.id_listing }));
    } else {
      continue;
    }
    const median = weightedQuantile(pool, 0.5);
    const p25 = weightedQuantile(pool, 0.25);
    const p75 = weightedQuantile(pool, 0.75);
    const spread =
      window === 'benchmark'
        ? bench!.spread
        : median > 0 ? Math.round(((p75 - p25) / median) * 1000) / 1000 : null;
    const listings = new Set(pool.filter((p) => p.id !== 0).map((p) => p.id)).size;
    // on the benchmark path the evidence is the cell's lifetime
    const evidence = window === 'benchmark' ? Math.max(listings, lifetime) : listings;
    const excludedListings = (reason: Reason): number =>
      new Set(pts.filter((p) => p.reason === reason).map((p) => p.id_listing)).size;
    const reasons: string[] = [...benchReasons];
    if (evidence < ESTIMATE_MIN_LISTINGS && window !== 'benchmark') {
      reasons.push(`${listings} listing${listings === 1 ? '' : 's'}`);
    }
    if (spread !== null && spread > ESTIMATE_MAX_SPREAD) reasons.push('wide spread');
    if (window === 'previous_patch') reasons.push('previous patch only');
    const storefront = excludedListings('storefront');
    const soldOut = excludedListings('sold_out');
    if (storefront > 0) reasons.push(`${storefront} storefront ignored`);
    rows.push({
      commodity_uuid: head.commodity_uuid!,
      quality: head.quality!,
      operation: head.operation,
      unit,
      unit_price: Math.round(median),
      price_per_scu: Math.round(median),
      blend_window: window,
      game_version: version,
      n_reliable: new Set(pool.filter((p) => p.id !== 0 && p.w >= CLASS_WEIGHT.reliable).map((p) => p.id)).size,
      n_unclassified: new Set(pool.filter((p) => p.id !== 0 && p.w < CLASS_WEIGHT.reliable).map((p) => p.id)).size,
      n_storefront: storefront,
      n_sold_out: soldOut,
      n_excluded: new Set(pts.filter((p) => p.weight === 0).map((p) => p.id_listing)).size,
      spread,
      unreliable:
        evidence < ESTIMATE_MIN_LISTINGS ||
        (spread !== null && spread > ESTIMATE_MAX_SPREAD) ||
        window === 'previous_patch',
      reason: reasons.length ? reasons.join(' · ') : null,
      benchmark: bench?.price ?? null,
      benchmark_days: bench?.days ?? 0,
      benchmark_patches: bench?.patches ?? 0,
      lifetime_listings: lifetime,
    });
  }
  return rows.sort((a, b) =>
    `${a.commodity_uuid}${a.quality}${a.operation}`.localeCompare(
      `${b.commodity_uuid}${b.quality}${b.operation}`,
    ),
  );
}

// ---- the day ----------------------------------------------------------------

export interface MarketDayInput {
  today: string;
  fetchedListings: FetchedListing[];
  /** every listing already stored for the swept items */
  priorListings: ListingRow[];
  /** trail for prior listings (oldest first per listing) */
  priorObservations: Observation[];
  /** today's history rows + the stored window the blend needs */
  snapshots: SnapshotRow[];
  puVersions: Array<{ version: string; seen_at: string }>;
  materialNameByUuid: Map<string, string>;
  /** bracket averages as the per-SCU reference fallback: `${item}|${bracket}` → price */
  bracketAverage: Map<string, number>;
  overrides: SellerOverrides;
  /** 024b: every persisted daily stat for the swept materials */
  dailyStats?: DailyStatRow[];
  /** 024b: distinct listings ever seen per `uuid|quality|op` */
  lifetimeListings?: Map<string, number>;
  /** 064: the unit each good is counted in; absent = every good is SCU */
  nativeUnits?: Map<string, NativeUnit>;
}

export interface MarketDayOutput {
  listings: ListingRow[];
  observations: Observation[];
  sellers: SellerRow[];
  dailyStats: DailyStatRow[];
  estimates: EstimateRow[];
  /** 064: live one-tier buy orders */
  tierBids: TierBidRow[];
}

export function uexBracketFor(quality: number): number {
  if (quality <= 0) return 0;
  if (quality <= 499) return 1;
  if (quality <= 599) return 2;
  if (quality <= 699) return 3;
  if (quality <= 799) return 4;
  if (quality <= 899) return 5;
  if (quality <= 949) return 6;
  return 7;
}

/**
 * The 30-day median of directly-priced snapshots per (item, bracket),
 * else the bracket average: scu-priced rows for an SCU good, per-unit
 * rows for a piece good (064) — each in the good's native unit.
 */
function buildReference(
  snapshots: SnapshotRow[],
  bracketAverage: Map<string, number>,
  today: string,
  unitOf: UnitOf = ALL_SCU,
): ClassifyContext['referencePerScu'] {
  const since = addDays(today, -30);
  const byKey = new Map<string, number[]>();
  for (const s of snapshots) {
    if (s.quality === null || s.seen_on <= since) continue;
    let direct: number;
    if (unitOf(s.commodity_uuid) === 'piece') {
      if ((s.unit ?? 'unit').toLowerCase() !== 'unit') continue;
      direct = s.price;
    } else {
      if (!isScuUnit(s.unit)) continue;
      direct = s.unit!.toLowerCase() === 'cscu' ? s.price * 100 : s.price;
    }
    const k = `${s.uex_item_id}|${uexBracketFor(s.quality)}`;
    const arr = byKey.get(k) ?? [];
    arr.push(direct);
    byKey.set(k, arr);
  }
  return (item, quality) => {
    const k = `${item}|${uexBracketFor(quality ?? 0)}`;
    const arr = byKey.get(k);
    if (arr && arr.length >= 2) {
      return weightedQuantile(arr.map((v) => ({ v, w: 1 })), 0.5);
    }
    return bracketAverage.get(k) ?? null;
  };
}

/**
 * One sync day, purely: merge today's listings into the stored state,
 * extend the observation trail, profile sellers, classify, and blend.
 */
export function runMarketDay(input: MarketDayInput): MarketDayOutput {
  const { today } = input;
  const patch = patchInfoFrom(input.puVersions);
  const priorById = new Map(input.priorListings.map((l) => [l.id_listing, l]));

  // merged listing state (sync-derived fields only; classification later)
  const fetchedIds = new Set(input.fetchedListings.map((l) => l.id_listing));
  const merged = new Map<number, FetchedListing & { first_seen: string; last_seen: string; sold_out_on: string | null }>();
  for (const f of input.fetchedListings) {
    const prior = priorById.get(f.id_listing);
    merged.set(f.id_listing, {
      ...f,
      first_seen: prior?.first_seen ?? today,
      last_seen: today,
      sold_out_on: f.is_sold_out ? (prior?.sold_out_on ?? today) : null,
    });
  }
  for (const p of input.priorListings) {
    if (!merged.has(p.id_listing)) merged.set(p.id_listing, { ...p });
  }

  // observation trail: prior + today's for fetched listings
  const obsByListing = new Map<number, Observation[]>();
  for (const o of input.priorObservations) {
    if (o.seen_on === today) continue; // a re-run replaces today's row
    const arr = obsByListing.get(o.id_listing) ?? [];
    arr.push(o);
    obsByListing.set(o.id_listing, arr);
  }
  const unitOf = unitOfFrom(input.nativeUnits);
  const todayObs: Observation[] = [];
  for (const f of input.fetchedListings) {
    const { qty } = parseQuantityScu(f.title, f.description);
    const o: Observation = {
      id_listing: f.id_listing,
      seen_on: today,
      price: f.price,
      qty_scu: qty,
      qty_pieces:
        unitOf(f.commodity_uuid) === 'piece' ? parsePieceCount(f.title, f.description) : null,
      is_sold_out: f.is_sold_out,
    };
    todayObs.push(o);
    const arr = obsByListing.get(f.id_listing) ?? [];
    arr.push(o);
    obsByListing.set(f.id_listing, arr);
  }
  for (const arr of obsByListing.values()) arr.sort((a, b) => a.seen_on.localeCompare(b.seen_on));

  const sellers = profileSellers([...merged.values()], obsByListing, patch, input.overrides, today);
  const flaggedSellers = new Set(sellers.filter(isFlagged).map((s) => s.user_username));
  const referencePerScu = buildReference(input.snapshots, input.bracketAverage, today, unitOf);
  const commodityCategories = new Set(modalCategoryByItem([...merged.values()]).values());

  const listings: ListingRow[] = [];
  for (const m of merged.values()) {
    const c = classifyListing(m, obsByListing.get(m.id_listing) ?? [], {
      today,
      flaggedSellers,
      referencePerScu,
      materialNameByUuid: input.materialNameByUuid,
      commodityCategories,
      patch,
      gone: !fetchedIds.has(m.id_listing),
      nativeUnitByUuid: input.nativeUnits,
    });
    listings.push({ ...m, ...c });
  }
  listings.sort((a, b) => a.id_listing - b.id_listing);
  const listingById = new Map(listings.map((l) => [l.id_listing, l]));

  // today's rollup joins the persisted history (a re-run replaces the day)
  const todayStats = dailyStats(input.snapshots, listingById, referencePerScu, unitOf);

  // 064: the standing bids — one-tier buy orders still listed today
  const tierBids: TierBidRow[] = [];
  for (const l of listings) {
    if (l.reason !== 'tier_bid' || !fetchedIds.has(l.id_listing)) continue;
    if (!l.commodity_uuid || l.unit_price == null) continue;
    const range = parseQualityRange(l.title, l.description);
    const tier = range ? tierOfRange(range) : null;
    if (!range || tier === null) continue;
    tierBids.push({
      id_listing: l.id_listing,
      commodity_uuid: l.commodity_uuid,
      tier,
      quality_min: range.min,
      quality_max: range.max,
      price: Math.round(l.unit_price),
      unit: l.native_unit ?? 'scu',
      first_seen: l.first_seen,
      last_seen: l.last_seen,
    });
  }

  return {
    listings,
    observations: todayObs,
    sellers,
    dailyStats: todayStats,
    estimates: estimate(input.snapshots, listingById, patch, today, {
      dailyStats: groupDailyStats([...(input.dailyStats ?? []), ...todayStats]),
      lifetimeListings: input.lifetimeListings ?? new Map(),
    }, referencePerScu, unitOf),
    tierBids,
  };
}
