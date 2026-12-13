/**
 * Pending actions (feature 058): ledger changes Bosun proposes from
 * what the logbook saw — v1, commodity trades. Pure logic: pending is
 * DERIVED on read (events − completed − dismissed − bypassed), never
 * stored, so there is nothing to reconcile.
 */

export const PENDING_DAYS = 14;
/** a manual entry is usually stamped when typed, not when sold */
export const MATCH_WINDOW_MS = 24 * 60 * 60 * 1000;
/** "10M" for 10,108,800 is the same deal; another price is not */
export const MATCH_TOTAL_TOLERANCE = 0.05;
const SCU_EPSILON = 0.01;

export interface EventLike {
  id: number;
  occurred_at: string;
  kind: string;
  payload: Record<string, unknown>;
}

export interface PendingAction {
  eventId: number;
  at: string;
  direction: 'sell' | 'buy';
  materialUuid: string;
  scu: number;
  total: number;
  /** aUEC per SCU: stated by the log for a purchase, derived for a sale */
  unitPrice: number;
  shop: string;
  placeCode: string | null;
}

const number = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * A commodity trade event as a pending action; null when the event
 * lacks what a trade needs. A sale reads its quantity (`boxes_total`),
 * never its box list: the terminal's box list follows a stale
 * selection and counts a partly filled box as a full one.
 */
export function fromEvent(event: EventLike, placeCode: string | null): PendingAction | null {
  if (event.kind !== 'commodity_trade') return null;
  const p = event.payload;
  const materialUuid = typeof p.material_uuid === 'string' ? p.material_uuid : null;
  const total = number(p.total);
  const sold = p.direction === 'sold';
  const scu = sold ? number(p.boxes_total) : number(p.scu);
  if (!materialUuid || total === null || scu === null || scu <= 0) return null;
  if (!sold && p.direction !== 'bought') return null;
  const stated = number(p.unit_price_cscu);
  return {
    eventId: event.id,
    at: event.occurred_at,
    direction: sold ? 'sell' : 'buy',
    materialUuid,
    scu,
    total,
    unitPrice: !sold && stated !== null ? stated * 100 : total / scu,
    shop: typeof p.shop === 'string' ? p.shop : '',
    placeCode,
  };
}

/**
 * Where the player was at `at`: the code of the last arrival at or
 * before it, unless they had left again. `locations` in any order.
 */
export function placeAt(locations: EventLike[], at: string): string | null {
  let last: EventLike | null = null;
  for (const e of locations) {
    if (e.kind !== 'location' || e.occurred_at > at) continue;
    if (last === null || e.occurred_at > last.occurred_at || (e.occurred_at === last.occurred_at && e.id > last.id)) {
      last = e;
    }
  }
  if (last === null || last.payload.phase !== 'arrived') return null;
  const code = last.payload.code;
  return typeof code === 'string' && code && !code.startsWith('#') ? code : null;
}

export interface TradeLike {
  id: number;
  direction: 'buy' | 'sell';
  traded_at: string;
  lines: Array<{ material_uuid: string | null; quantity: number; unit: string; amount: number | null }>;
}

/**
 * Is this hand-recorded trade the deal the logbook saw? Same
 * direction, a line of the same material and quantity, within a day,
 * the money loosely the same (a bundled line has no money of its own
 * and matches on the rest).
 */
export function matches(action: PendingAction, trade: TradeLike): boolean {
  if (trade.direction !== action.direction) return false;
  if (Math.abs(new Date(trade.traded_at).getTime() - new Date(action.at).getTime()) > MATCH_WINDOW_MS) return false;
  return trade.lines.some(
    (l) =>
      l.material_uuid === action.materialUuid &&
      l.unit === 'scu' &&
      Math.abs(l.quantity - action.scu) <= SCU_EPSILON &&
      (l.amount === null || Math.abs(l.amount - action.total) <= action.total * MATCH_TOTAL_TOLERANCE),
  );
}

/**
 * The actions no hand-recorded trade accounts for. Oldest action
 * first, each trade used once: two identical sales and one manual
 * entry leave one pending.
 */
export function unmatched(actions: PendingAction[], trades: TradeLike[]): PendingAction[] {
  const free = [...trades].sort((a, b) => a.traded_at.localeCompare(b.traded_at));
  const out: PendingAction[] = [];
  for (const action of [...actions].sort((a, b) => a.at.localeCompare(b.at) || a.eventId - b.eventId)) {
    const i = free.findIndex((t) => matches(action, t));
    if (i >= 0) free.splice(i, 1);
    else out.push(action);
  }
  return out;
}

export interface StockLike {
  quality: number | null;
  quantity: number;
}

export interface QualityHint {
  /** filled only when the stock singles one quality out */
  quality: number | null;
  /** why it was filled — shown beside the "suggested" mark */
  why: 'only' | 'covers' | 'price' | null;
  /** qualities to offer first: those that could cover the sale */
  candidates: number[];
}

export const HINT_WORDS: Record<NonNullable<QualityHint['why']>, string> = {
  only: 'the only quality you hold of it here',
  covers: 'the only quality you hold enough of',
  price: 'the only quality this price fits',
};

/**
 * A terminal never mixes qualities in one deal, so selling N SCU means
 * at least N SCU of ONE quality was held. `stock`: the material's rows
 * within reach (several rows of one quality add up). `priceOf`: the
 * terminal's sell price per SCU for a quality, when known.
 */
export function qualityHint(
  action: Pick<PendingAction, 'scu' | 'unitPrice'>,
  stock: StockLike[],
  priceOf?: (quality: number) => number | null,
): QualityHint {
  const held = new Map<number, number>();
  for (const row of stock) {
    if (row.quality === null || row.quantity <= 0) continue;
    held.set(row.quality, (held.get(row.quality) ?? 0) + row.quantity);
  }
  const qualities = [...held.keys()].sort((a, b) => b - a);
  if (qualities.length === 1) return { quality: qualities[0], why: 'only', candidates: qualities };
  const covering = qualities.filter((q) => (held.get(q) ?? 0) + SCU_EPSILON >= action.scu);
  if (covering.length === 1) return { quality: covering[0], why: 'covers', candidates: covering };
  const pool = covering.length > 0 ? covering : qualities;
  if (priceOf) {
    const priced = pool.filter((q) => {
      const price = priceOf(q);
      return price !== null && Math.abs(price - action.unitPrice) < 0.5;
    });
    if (priced.length === 1) return { quality: priced[0], why: 'price', candidates: pool };
  }
  return { quality: null, why: null, candidates: pool };
}
