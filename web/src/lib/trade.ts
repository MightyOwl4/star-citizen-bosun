/**
 * Trade helpers (pure — unit tested): bucket price resolution over the
 * synced UEX data, holdings assessment, and the sell-side stock
 * arithmetic (locations and transits both allow partial subtraction).
 */
import { patchOf } from '@/lib/patch';
import { uexBracketFor } from '@/lib/quality';
import { round2 } from '@/lib/quantity';
import type { HoldingRow, TransitCargoRow } from '@/types/materials';
import type { CommodityAvgRow, MarketPriceRow } from '@/types/trade';

/** Below this many active listings a market average is weak evidence. */
export const CONFIDENT_LISTINGS_MIN = 3;


// ---- price book -----------------------------------------------------

export interface PriceBook {
  /** sell averages keyed by `${uuid}|${uexBracket}` */
  marketSell: Map<string, MarketPriceRow>;
  /** terminal sell baseline keyed by commodity uuid */
  terminalSell: Map<string, number>;
  /** buy averages keyed by `${uuid}|${uexBracket}` (wishlist, 015) */
  marketBuy: Map<string, MarketPriceRow>;
  /** terminal buy baseline keyed by commodity uuid */
  terminalBuy: Map<string, number>;
}

export function buildPriceBook(
  market: MarketPriceRow[],
  commodities: CommodityAvgRow[],
): PriceBook {
  const marketSell = new Map<string, MarketPriceRow>();
  const marketBuy = new Map<string, MarketPriceRow>();
  for (const m of market) {
    (m.operation === 'sell' ? marketSell : marketBuy).set(
      `${m.item_uuid}|${m.quality_tier}`,
      m,
    );
  }
  const terminalSell = new Map<string, number>();
  const terminalBuy = new Map<string, number>();
  for (const c of commodities) {
    if (!c.commodity_uuid) continue;
    if (c.price_sell_avg !== null && c.price_sell_avg > 0) {
      terminalSell.set(c.commodity_uuid, Number(c.price_sell_avg));
    }
    if (c.price_buy_avg !== null && c.price_buy_avg > 0) {
      terminalBuy.set(c.commodity_uuid, Number(c.price_buy_avg));
    }
  }
  return { marketSell, terminalSell, marketBuy, terminalBuy };
}

export interface ResolvedPrice {
  unitPrice: number | null;
  source: 'market' | 'terminal' | null;
  /** true when the price rests on fewer listings than the threshold */
  lowEvidence: boolean;
}

/**
 * Preference order: confident marketplace bracket average (30d window,
 * falling back to the current one) → terminal baseline → weak market
 * average (flagged) → nothing. `uuids` lists every uuid the subject is
 * known by (a gem holding: item uuid + its commodity uuid).
 */
function resolvePrice(
  marketMap: Map<string, MarketPriceRow>,
  terminalMap: Map<string, number>,
  uuids: string[],
  quality: number | null,
  prefer: 'market' | 'terminal',
): ResolvedPrice {
  const bracket = quality === null ? 0 : uexBracketFor(quality);
  const fromTerminal = (): ResolvedPrice | null => {
    for (const uuid of uuids) {
      const t = terminalMap.get(uuid);
      if (t !== undefined) return { unitPrice: t, source: 'terminal', lowEvidence: false };
    }
    return null;
  };

  if (prefer === 'terminal') {
    const t = fromTerminal();
    if (t) return t;
  }
  let weak: MarketPriceRow | null = null;
  for (const uuid of uuids) {
    const m = marketMap.get(`${uuid}|${bracket}`);
    if (!m) continue;
    const price = m.price_avg_month ?? m.price_avg;
    if (price === null) continue;
    if (m.listings_count >= CONFIDENT_LISTINGS_MIN) {
      return { unitPrice: Number(price), source: 'market', lowEvidence: false };
    }
    weak ??= m;
  }
  if (prefer === 'market') {
    const t = fromTerminal();
    if (t) return t;
  }
  if (weak) {
    return {
      unitPrice: Number(weak.price_avg_month ?? weak.price_avg),
      source: 'market',
      lowEvidence: true,
    };
  }
  return { unitPrice: null, source: null, lowEvidence: false };
}

/**
 * `prefer` picks the economy the estimate should lead with: kiosk
 * (commodity-terminal) deals track terminal prices, while UEX/Discord
 * deals land near the player-market bracket averages. Default keeps
 * the historical market-first order.
 */
export function resolveSellPrice(
  book: PriceBook,
  uuids: string[],
  quality: number | null,
  prefer: 'market' | 'terminal' = 'market',
): ResolvedPrice {
  return resolvePrice(book.marketSell, book.terminalSell, uuids, quality, prefer);
}

const NO_TERMINAL = new Map<string, number>();

/** What acquiring the missing stock costs (wishlist, 015).
 *
 * Commodity terminals accept ANY quality when selling to them, but the
 * only stock you can ever buy FROM one is q500 — a terminal "buy
 * price" for any other bracket would price a purchase the game does
 * not offer. Every other quality is player-market or nothing. */
export function resolveBuyPrice(
  book: PriceBook,
  uuids: string[],
  quality: number | null,
  prefer: 'market' | 'terminal' = 'market',
): ResolvedPrice {
  const terminal = quality === 500 ? book.terminalBuy : NO_TERMINAL;
  return resolvePrice(book.marketBuy, terminal, uuids, quality, prefer);
}

// ---- assessment -----------------------------------------------------

export interface AssessmentBucket {
  quality: number | null;
  quantity: number;
  price: ResolvedPrice;
  /** quantity × unit price; null when unpriced */
  value: number | null;
}

export interface AssessmentRow {
  /** primary subject uuid — material, or the item uuid for gems */
  subjectUuid: string;
  kind: 'material' | 'item';
  unit: 'scu' | 'count';
  buckets: AssessmentBucket[];
  totalQuantity: number;
  /** sum of priced buckets */
  totalValue: number;
  /** true when any bucket had no price at all */
  hasUnpriced: boolean;
}

/**
 * Value everything owned. Buckets are exact quality values (holdings
 * are quantized to tier constants anyway); the view lays them out.
 * `commodityByItem` maps item uuid → commodity uuid so gems price
 * under whichever uuid UEX actually lists.
 */
export function assessHoldings(
  holdings: HoldingRow[],
  commodityByItem: Map<string, string>,
  book: PriceBook,
): { rows: AssessmentRow[]; totalValue: number } {
  const rows = new Map<string, AssessmentRow>();
  for (const h of holdings) {
    const subjectUuid = h.material_uuid ?? h.item_uuid;
    if (!subjectUuid) continue;
    const kind = h.material_uuid !== null ? 'material' : 'item';
    // Items-context stock (012, non-gem item rows) stays out: the
    // materials-shaped view has no row to show its value on, and item
    // valuation is the Items feature's stage-2 concern.
    if (kind === 'item' && !commodityByItem.has(subjectUuid)) continue;
    const row = rows.get(subjectUuid) ?? {
      subjectUuid,
      kind,
      unit: h.unit,
      buckets: [],
      totalQuantity: 0,
      totalValue: 0,
      hasUnpriced: false,
    };
    rows.set(subjectUuid, row);
    const qty = Number(h.quantity);
    row.totalQuantity = round2(row.totalQuantity + qty);
    const bucket = row.buckets.find((b) => b.quality === h.quality);
    if (bucket) {
      bucket.quantity = round2(bucket.quantity + qty);
      bucket.value = bucket.price.unitPrice === null
        ? null
        : Math.round(bucket.quantity * bucket.price.unitPrice);
    } else {
      const uuids =
        kind === 'material'
          ? [subjectUuid]
          : [subjectUuid, ...(commodityByItem.has(subjectUuid)
              ? [commodityByItem.get(subjectUuid)!]
              : [])];
      const price = resolveSellPrice(book, uuids, h.quality);
      row.buckets.push({
        quality: h.quality,
        quantity: qty,
        price,
        value: price.unitPrice === null ? null : Math.round(qty * price.unitPrice),
      });
    }
  }
  let totalValue = 0;
  for (const row of rows.values()) {
    row.buckets.sort((a, b) => (b.quality ?? -1) - (a.quality ?? -1));
    row.totalValue = row.buckets.reduce((acc, b) => acc + (b.value ?? 0), 0);
    row.hasUnpriced = row.buckets.some((b) => b.value === null);
    totalValue += row.totalValue;
  }
  return { rows: [...rows.values()], totalValue };
}

// ---- tier-cell trade signal ----------------------------------------

export interface TradeSignal {
  /** kiosk total for the bucket (qty × terminal avg); null unknown */
  kioskTotal: number | null;
  /** UEX marketplace total for the bucket; null when no bracket data */
  uexTotal: number | null;
  /** the user's hassle criteria: premium% OR absolute gain — met, on
   * confident evidence only */
  worth: boolean;
}

/**
 * Bosun doesn't decide — it makes deciding easy (user design,
 * 2026-07-19): each tier cell shows kiosk vs UEX totals, and the UEX
 * side lights up only when EITHER user threshold clears — the premium
 * percentage ("won't fly out for 20% more") or the absolute gain
 * ("600 SCU at a small premium is still millions"). Thin marketplace
 * evidence (< CONFIDENT_LISTINGS_MIN listings) never lights up.
 */
export function tradeSignal(
  quantity: number,
  quality: number | null,
  uuids: string[],
  book: PriceBook,
  prefs: { uexMinPremiumPct: number; uexMinGainAuec: number },
): TradeSignal {
  let kioskUnit: number | null = null;
  for (const uuid of uuids) {
    const t = book.terminalSell.get(uuid);
    if (t !== undefined) {
      kioskUnit = t;
      break;
    }
  }
  const bracket = quality === null ? 0 : uexBracketFor(quality);
  let uexUnit: number | null = null;
  let confident = false;
  for (const uuid of uuids) {
    const m = book.marketSell.get(`${uuid}|${bracket}`);
    if (!m) continue;
    const price = m.price_avg_month ?? m.price_avg;
    if (price === null) continue;
    uexUnit = Number(price);
    confident = m.listings_count >= CONFIDENT_LISTINGS_MIN;
    break;
  }
  const kioskTotal = kioskUnit !== null ? Math.round(quantity * kioskUnit) : null;
  const uexTotal = uexUnit !== null ? Math.round(quantity * uexUnit) : null;
  let worth = false;
  if (confident && kioskUnit !== null && uexUnit !== null) {
    const premiumPct = (uexUnit / kioskUnit - 1) * 100;
    const gain = (uexTotal ?? 0) - (kioskTotal ?? 0);
    worth = premiumPct >= prefs.uexMinPremiumPct || gain >= prefs.uexMinGainAuec;
  }
  return { kioskTotal, uexTotal, worth };
}

// ---- sell-side stock arithmetic ------------------------------------

export interface CargoPick {
  cargo: TransitCargoRow;
  take: number;
}

export function cargoPickValid(p: CargoPick): boolean {
  // same half-centi tolerance as pickValid: rounded takes vs raw floats
  return p.take > 0 && p.take <= Number(p.cargo.quantity) + 0.005;
}

/** Partial subtraction from transit cargo — null quantity = delete. */
export function planCargoDecrements(
  picks: CargoPick[],
): Array<{ id: number; quantity: number | null }> {
  return picks.map((p) => {
    const rest = round2(Number(p.cargo.quantity) - p.take);
    return { id: p.cargo.id, quantity: rest > 0 ? rest : null };
  });
}

/** aUEC deals settle in whole credits. */
export function lineAmount(quantity: number, unitPrice: number): number {
  return Math.round(quantity * unitPrice);
}

// ---- trade log filter -----------------------------------------------

export interface LogFilter {
  /** YYYY-MM-DD, inclusive */
  from: string | null;
  to: string | null;
  facility: 'commodity' | 'uex' | 'discord' | null;
  /** material/item uuids; empty = all */
  subjects: string[];
  /** location uuid; transit-drawn sells carry no location and never
   * match a location filter */
  location?: string | null;
}

/**
 * Narrow the ledger: date range, channel, location, and resources.
 * With a resource filter active, matching trades keep ONLY their
 * matching lines — so the balance answers "how did I do on THESE
 * goods", not polluted by whatever else rode in the same deal.
 */
export function filterTradeLog<
  T extends {
    facility: string;
    traded_at: string;
    location_uuid: string | null;
    lines: Array<{ material_uuid: string | null; item_uuid: string | null }>;
  },
>(trades: T[], f: LogFilter): T[] {
  const fromMs = f.from ? new Date(`${f.from}T00:00:00`).getTime() : null;
  const toMs = f.to ? new Date(`${f.to}T23:59:59.999`).getTime() : null;
  const subjects = new Set(f.subjects);
  const out: T[] = [];
  for (const t of trades) {
    const ts = new Date(t.traded_at).getTime();
    if (fromMs !== null && ts < fromMs) continue;
    if (toMs !== null && ts > toMs) continue;
    if (f.facility !== null && t.facility !== f.facility) continue;
    if (f.location != null && t.location_uuid !== f.location) continue;
    if (subjects.size > 0) {
      const lines = t.lines.filter(
        (l) => subjects.has(l.material_uuid ?? '') || subjects.has(l.item_uuid ?? ''),
      );
      if (lines.length === 0) continue;
      out.push({ ...t, lines });
    } else {
      out.push(t);
    }
  }
  return out;
}

// ---- trade balance --------------------------------------------------

export interface BalanceTrade {
  direction: 'buy' | 'sell';
  recorded_build: string;
  lines: Array<{ amount: number }>;
}

/** The patch a trade belongs to — mixed stamps ("4.10" typed on patch
 * day, the full build string once the snapshot syncs) group together. */
export function tradePatch(recordedBuild: string): string {
  return patchOf(recordedBuild) || '(unknown)';
}

/**
 * The Bosun-tracked trading balance: sells earn, buys spend. Broken
 * down per patch (016 — the log's demarcation subtotals) because
 * patch economies are incomparable.
 */
export function tradeBalances(trades: BalanceTrade[]): {
  total: number;
  perPatch: Array<{ patch: string; balance: number }>;
} {
  const perPatch = new Map<string, number>();
  let total = 0;
  for (const t of trades) {
    const sum = t.lines.reduce((acc, l) => acc + Number(l.amount), 0);
    const signed = t.direction === 'sell' ? sum : -sum;
    total += signed;
    const patch = tradePatch(t.recorded_build);
    perPatch.set(patch, (perPatch.get(patch) ?? 0) + signed);
  }
  return {
    total,
    perPatch: [...perPatch.entries()].map(([patch, balance]) => ({ patch, balance })),
  };
}
