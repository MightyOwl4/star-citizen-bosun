/**
 * Trade helpers (pure — unit tested): bucket price resolution over the
 * synced UEX data, holdings assessment, and the sell-side stock
 * arithmetic (locations and transits both allow partial subtraction).
 */
import { toPayload } from '@/lib/boxes';
import type { TransitPick } from '@/lib/logistics';
import { patchOf } from '@/lib/patch';
import { QUALITY_BRACKETS, tierIndexFor, uexBracketFor } from '@/lib/quality';
import { round3 } from '@/lib/quantity';
import type { HoldingRow, TransitCargoRow } from '@/types/materials';
import type { CommodityAvgRow, MarketEstimateRow, MarketPriceRow } from '@/types/trade';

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
  /** Bosun's own estimates (024) per material, ascending quality */
  estimateSell: Map<string, MarketEstimateRow[]>;
  estimateBuy: Map<string, MarketEstimateRow[]>;
}

export function buildPriceBook(
  market: MarketPriceRow[],
  commodities: CommodityAvgRow[],
  estimates: MarketEstimateRow[] = [],
): PriceBook {
  const marketSell = new Map<string, MarketPriceRow>();
  const marketBuy = new Map<string, MarketPriceRow>();
  for (const m of market) {
    (m.operation === 'sell' ? marketSell : marketBuy).set(
      `${m.item_uuid}|${m.quality_tier}`,
      m,
    );
  }
  const estimateSell = new Map<string, MarketEstimateRow[]>();
  const estimateBuy = new Map<string, MarketEstimateRow[]>();
  for (const e of estimates) {
    const map = e.operation === 'sell' ? estimateSell : estimateBuy;
    const arr = map.get(e.commodity_uuid) ?? [];
    arr.push(e);
    map.set(e.commodity_uuid, arr);
  }
  for (const arr of [...estimateSell.values(), ...estimateBuy.values()]) {
    arr.sort((a, b) => a.quality - b.quality);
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
  return { marketSell, terminalSell, marketBuy, terminalBuy, estimateSell, estimateBuy };
}

export interface ResolvedPrice {
  unitPrice: number | null;
  source: 'market' | 'terminal' | null;
  /** true when the price is flagged — thin listings, wide spread,
   * previous-patch data (024) or fewer bracket listings than the
   * threshold. Shown as a warning glyph, never as a dimmed number. */
  lowEvidence: boolean;
  /** why it is flagged ("2 listings · 1 storefront ignored"); null when not */
  reason: string | null;
}

/**
 * The estimate's price, in the unit the row says (064): the good's
 * native unit — SCU or piece. A row written before 064 carries only
 * the per-SCU column.
 */
export function estimatePrice(e: MarketEstimateRow): number {
  return Number(e.unit_price ?? e.price_per_scu);
}

/**
 * The estimate for a quality: the nearest estimated quality inside the
 * same UEX bracket (q907 answers for q905; q970 never answers for
 * q907). Ties go to the higher quality.
 */
export function nearestEstimate(
  list: MarketEstimateRow[] | undefined,
  quality: number | null,
): MarketEstimateRow | null {
  if (!list || quality === null) return null;
  const bracket = uexBracketFor(quality);
  let best: MarketEstimateRow | null = null;
  for (const e of list) {
    if (uexBracketFor(e.quality) !== bracket) continue;
    const d = Math.abs(e.quality - quality);
    const bd = best === null ? Infinity : Math.abs(best.quality - quality);
    if (d < bd || (d === bd && best !== null && e.quality > best.quality)) best = e;
  }
  return best;
}

const NO_TERMINAL = new Map<string, number>();

/**
 * Preference order: Bosun's own estimate (024, exact-quality, already
 * cleaned of storefronts/sold-out/lots) → confident marketplace bracket
 * average (30d window, falling back to the current one) → terminal
 * baseline → weak market average (flagged) → nothing. `uuids` lists
 * every uuid the subject is known by (a gem holding: item uuid + its
 * commodity uuid).
 */
function resolvePrice(
  marketMap: Map<string, MarketPriceRow>,
  estimateMap: Map<string, MarketEstimateRow[]>,
  terminalMap: Map<string, number>,
  uuids: string[],
  quality: number | null,
  prefer: 'market' | 'terminal',
): ResolvedPrice {
  const bracket = quality === null ? 0 : uexBracketFor(quality);
  const fromTerminal = (): ResolvedPrice | null => {
    for (const uuid of uuids) {
      const t = terminalMap.get(uuid);
      if (t !== undefined) {
        return { unitPrice: t, source: 'terminal', lowEvidence: false, reason: null };
      }
    }
    return null;
  };

  if (prefer === 'terminal') {
    const t = fromTerminal();
    if (t) return t;
  }
  for (const uuid of uuids) {
    const e = nearestEstimate(estimateMap.get(uuid), quality);
    if (e) {
      return {
        unitPrice: estimatePrice(e),
        source: 'market',
        lowEvidence: e.unreliable,
        reason: e.unreliable ? (e.reason ?? 'thin evidence') : null,
      };
    }
  }
  let weak: MarketPriceRow | null = null;
  for (const uuid of uuids) {
    const m = marketMap.get(`${uuid}|${bracket}`);
    if (!m) continue;
    const price = m.price_avg_month ?? m.price_avg;
    if (price === null) continue;
    if (m.listings_count >= CONFIDENT_LISTINGS_MIN) {
      return { unitPrice: Number(price), source: 'market', lowEvidence: false, reason: null };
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
      reason: `${weak.listings_count} listing${weak.listings_count === 1 ? '' : 's'}`,
    };
  }
  return { unitPrice: null, source: null, lowEvidence: false, reason: null };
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
  return resolvePrice(book.marketSell, book.estimateSell, book.terminalSell, uuids, quality, prefer);
}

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
  return resolvePrice(book.marketBuy, book.estimateBuy, terminal, uuids, quality, prefer);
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
  /** true when any priced bucket rides a flagged (low-evidence) price */
  hasLowEvidence: boolean;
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
      hasLowEvidence: false,
    };
    rows.set(subjectUuid, row);
    const qty = Number(h.quantity);
    row.totalQuantity = round3(row.totalQuantity + qty);
    const bucket = row.buckets.find((b) => b.quality === h.quality);
    if (bucket) {
      bucket.quantity = round3(bucket.quantity + qty);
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
    row.hasLowEvidence = row.buckets.some((b) => b.value !== null && b.price.lowEvidence);
    totalValue += row.totalValue;
  }
  return { rows: [...rows.values()], totalValue };
}

// ---- tier-cell trade signal ----------------------------------------

export interface TradeSignal {
  /** terminal sell average per SCU; null unknown */
  kioskUnit: number | null;
  /** UEX market price per native unit — SCU or piece (estimate, else bracket average); null unknown */
  uexUnit: number | null;
  /** kiosk total for the bucket (qty × terminal avg); null unknown */
  kioskTotal: number | null;
  /** UEX marketplace total for the bucket; null when no market data */
  uexTotal: number | null;
  /** the user's hassle criteria: premium% OR absolute gain — met.
   * Reliability does NOT gate this (024): colour says profitability,
   * the glyph says trust. */
  worth: boolean;
  /** the UEX price is flagged — render the warning glyph */
  unreliable: boolean;
  reason: string | null;
}

/**
 * Bosun doesn't decide — it makes deciding easy (user design,
 * 2026-07-19): each tier cell shows kiosk vs UEX, and the UEX side
 * lights up when EITHER user threshold clears — the premium percentage
 * ("won't fly out for 20% more") or the absolute gain ("600 SCU at a
 * small premium is still millions"). Since 024 thin evidence no longer
 * mutes the cell: it carries a warning glyph with the reason instead,
 * so a profitable-but-thin spot is green WITH a glyph.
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
  const uex = resolvePrice(
    book.marketSell, book.estimateSell, NO_TERMINAL, uuids, quality, 'market',
  );
  const uexUnit = uex.unitPrice;
  const kioskTotal = kioskUnit !== null ? Math.round(quantity * kioskUnit) : null;
  const uexTotal = uexUnit !== null ? Math.round(quantity * uexUnit) : null;
  let worth = false;
  if (kioskUnit !== null && uexUnit !== null) {
    const premiumPct = (uexUnit / kioskUnit - 1) * 100;
    const gain = (uexTotal ?? 0) - (kioskTotal ?? 0);
    worth = premiumPct >= prefs.uexMinPremiumPct || gain >= prefs.uexMinGainAuec;
  }
  return {
    kioskUnit,
    uexUnit,
    kioskTotal,
    uexTotal,
    worth,
    unreliable: uex.lowEvidence,
    reason: uex.reason,
  };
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
    const rest = round3(Number(p.cargo.quantity) - p.take);
    return { id: p.cargo.id, quantity: rest > 0 ? rest : null };
  });
}

/** aUEC deals settle in whole credits. */
export function lineAmount(quantity: number, unitPrice: number): number {
  return Math.round(quantity * unitPrice);
}

// ---- bundle (047) ----------------------------------------------------

/**
 * The bundle line: a trade struck as one price for a set carries its
 * money on one subject-less line, and the goods lines in it carry no
 * money at all (null price, null amount — their quantity stays exact).
 * Any split across the pieces would be fiction.
 */
export function isBundleLine(l: { material_uuid: string | null; item_uuid: string | null }): boolean {
  return l.material_uuid === null && l.item_uuid === null;
}

/** the bundle line as a row to insert (the transit path writes lines
 * itself; the location path leaves it to record_sell) */
export function bundleLine(total: number): {
  material_uuid: null;
  item_uuid: null;
  quality: null;
  quantity: 1;
  unit: 'count';
  unit_price: number;
  amount: number;
} {
  const t = Math.round(total);
  return { material_uuid: null, item_uuid: null, quality: null, quantity: 1, unit: 'count', unit_price: t, amount: t };
}

export interface SellHead {
  facility: 'commodity' | 'uex' | 'discord' | 'direct';
  peerHandle: string;
  /** null only for a donation of money alone (068) */
  locationUuid: string | null;
  recordedBuild: string;
  /** 068: given away — the lines go unpriced, bundleTotal is the money given */
  donate?: boolean;
}

/** the record_sell(p_head, p_lines) call (00083, 00092) for a sell
 * from a location, one transaction: the server copies each holding's
 * identity into the line, keeps the boxes handed over, shrinks the
 * origin, and adds the bundle line when `bundleTotal` covers unpriced
 * picks (unit_price null) */
export function recordSellPayload(
  head: SellHead,
  picks: ReadonlyArray<TransitPick & { unitPrice: number | null }>,
  bundleTotal: number | null = null,
  /** 070: the unpriced picks are exactly this many whole sets */
  bundleSet: { name: string; count: number } | null = null,
): { p_head: Record<string, unknown>; p_lines: Array<Record<string, unknown>> } {
  return {
    p_head: {
      facility: head.facility,
      peer_handle: head.peerHandle,
      location_uuid: head.locationUuid,
      recorded_build: head.recordedBuild,
      ...(head.donate ? { direction: 'donate' } : {}),
      ...(bundleTotal !== null ? { bundle_total: Math.round(bundleTotal) } : {}),
      // a set's name rides only with a sale's bundle money
      ...(bundleTotal !== null && bundleSet !== null && !head.donate ? { bundle_set: bundleSet } : {}),
    },
    p_lines: picks.map((p) => ({
      holding_id: p.holding.id,
      quantity: round3(p.take),
      unit_price: head.donate ? null : p.unitPrice,
      ...(p.boxes && p.boxes.length > 0 ? { boxes: p.boxes.map(toPayload) } : {}),
    })),
  };
}

// ---- trade log filter -----------------------------------------------

export interface LogFilter {
  /** YYYY-MM-DD, inclusive */
  from: string | null;
  to: string | null;
  facility: 'commodity' | 'uex' | 'discord' | null;
  /** bought, sold or donated; null/absent = all */
  direction?: 'buy' | 'sell' | 'donate' | null;
  /** material/item uuids; empty = all */
  subjects: string[];
  /** location uuid; transit-drawn sells carry no location and never
   * match a location filter */
  location?: string | null;
  /** part of the other player's handle, case ignored; a trade with no
   * handle on it (a kiosk) never matches (067) */
  peer?: string | null;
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
    direction?: string;
    traded_at: string;
    location_uuid: string | null;
    peer_handle?: string | null;
    lines: Array<{ material_uuid: string | null; item_uuid: string | null }>;
  },
>(trades: T[], f: LogFilter): T[] {
  const peer = f.peer?.trim().toLowerCase() || null;
  const fromMs = f.from ? new Date(`${f.from}T00:00:00`).getTime() : null;
  const toMs = f.to ? new Date(`${f.to}T23:59:59.999`).getTime() : null;
  const subjects = new Set(f.subjects);
  const out: T[] = [];
  for (const t of trades) {
    const ts = new Date(t.traded_at).getTime();
    if (fromMs !== null && ts < fromMs) continue;
    if (toMs !== null && ts > toMs) continue;
    if (f.facility !== null && t.facility !== f.facility) continue;
    if (f.direction != null && t.direction !== f.direction) continue;
    if (f.location != null && t.location_uuid !== f.location) continue;
    if (peer !== null && !(t.peer_handle ?? '').toLowerCase().includes(peer)) continue;
    if (subjects.size > 0) {
      const goods = t.lines.filter(
        (l) => subjects.has(l.material_uuid ?? '') || subjects.has(l.item_uuid ?? ''),
      );
      if (goods.length === 0) continue;
      // a bundle line rides along: it is the only money a bundled
      // deal's goods brought (047)
      const lines = t.lines.filter((l) => goods.includes(l) || isBundleLine(l));
      out.push({ ...t, lines });
    } else {
      out.push(t);
    }
  }
  return out;
}

// ---- peer anonymization ---------------------------------------------

/**
 * Screenshot mode: every distinct peer handle becomes "Trader N",
 * numbered by first appearance in the given order. Build it over the
 * FULL ledger, not the filtered slice, so filters never renumber a
 * peer mid-session.
 */
export function peerAliases(
  trades: Array<{ peer_handle: string | null }>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of trades) {
    if (t.peer_handle && !out.has(t.peer_handle)) {
      out.set(t.peer_handle, `Trader ${out.size + 1}`);
    }
  }
  return out;
}

// ---- trade balance --------------------------------------------------

export interface BalanceTrade {
  direction: 'buy' | 'sell' | 'donate';
  recorded_build: string;
  lines: Array<{ amount: number | null }>;
}

/** what was given away (068): the money, and the goods — which have
 * no price, so they are counted, never added up in aUEC */
export interface DonatedTotals {
  /** how many donations */
  count: number;
  money: number;
  goods: Array<{ key: string; subject: 'material' | 'item'; unit: 'scu' | 'count'; quantity: number }>;
}

export function donatedTotals(
  trades: ReadonlyArray<{
    direction: string;
    lines: ReadonlyArray<{
      material_uuid: string | null;
      item_uuid: string | null;
      quantity: number | string;
      unit: 'scu' | 'count';
      amount: number | null;
    }>;
  }>,
): DonatedTotals {
  const goods = new Map<string, DonatedTotals['goods'][number]>();
  let money = 0;
  let count = 0;
  for (const t of trades) {
    if (t.direction !== 'donate') continue;
    count += 1;
    for (const l of t.lines) {
      const key = l.material_uuid ?? l.item_uuid;
      if (key === null) {
        money += Number(l.amount ?? 0);
        continue;
      }
      const row = goods.get(key) ?? {
        key,
        subject: l.material_uuid ? ('material' as const) : ('item' as const),
        unit: l.unit,
        quantity: 0,
      };
      row.quantity = round3(row.quantity + Number(l.quantity));
      goods.set(key, row);
    }
  }
  return { count, money, goods: [...goods.values()].sort((a, b) => b.quantity - a.quantity) };
}

/** The patch a trade belongs to — mixed stamps ("4.10" typed on patch
 * day, the full build string once the snapshot syncs) group together. */
export function tradePatch(recordedBuild: string): string {
  return patchOf(recordedBuild) || '(unknown)';
}

/**
 * The Bosun-tracked trading balance: sells earn, buys spend; a
 * donation is no trade and counts nothing here (068). Broken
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
    if (t.direction === 'donate') continue;
    // an unpriced line (in a bundle, 047) counts nothing of its own
    const sum = t.lines.reduce((acc, l) => acc + Number(l.amount ?? 0), 0);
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

// ---- priced empty tiers (024) ----------------------------------------

/**
 * For a material's empty tier cells: which quality should price the
 * cell. An estimate inside the tier wins (the best-evidenced one, ties
 * to the higher quality) and is shown as "q907"; otherwise the tier's
 * top quality picks the bracket average and no quality is displayed.
 */
export function representativeQualities(
  uuids: string[],
  book: PriceBook,
): Map<number, { quality: number; fromEstimate: boolean }> {
  const out = new Map<number, { quality: number; fromEstimate: boolean; evidence: number }>();
  for (const uuid of uuids) {
    for (const e of book.estimateSell.get(uuid) ?? []) {
      const tier = tierIndexFor(e.quality);
      if (tier < 0) continue;
      const evidence = e.n_reliable * 2 + e.n_unclassified;
      const prev = out.get(tier);
      if (
        !prev ||
        evidence > prev.evidence ||
        (evidence === prev.evidence && e.quality > prev.quality)
      ) {
        out.set(tier, { quality: e.quality, fromEstimate: true, evidence });
      }
    }
  }
  QUALITY_BRACKETS.forEach(([, hi], tier) => {
    if (out.has(tier)) return;
    const bracket = uexBracketFor(hi);
    if (uuids.some((u) => book.marketSell.has(`${u}|${bracket}`))) {
      out.set(tier, { quality: hi, fromEstimate: false, evidence: 0 });
    }
  });
  return new Map([...out].map(([t, v]) => [t, { quality: v.quality, fromEstimate: v.fromEstimate }]));
}
