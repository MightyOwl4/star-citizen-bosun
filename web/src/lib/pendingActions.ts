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
  /** a commodity terminal deal, or aUEC moving between players */
  kind: 'commodity' | 'player';
  eventId: number;
  at: string;
  direction: 'sell' | 'buy';
  /** the money: the deal's total, or the amount transferred */
  total: number;
  placeCode: string | null;
  /** commodity only — a transfer says nothing of what was traded */
  materialUuid: string | null;
  scu: number | null;
  /** aUEC per SCU: stated by the log for a purchase, derived for a sale */
  unitPrice: number | null;
  shop: string;
  /** player only: the other player's in-game name */
  counterparty: string | null;
  /** every logbook event behind it: one, or the transfers of one deal */
  eventIds: number[];
}

/** A commodity action: its material, quantity and price are known. */
export type CommodityAction = PendingAction & { kind: 'commodity'; materialUuid: string; scu: number; unitPrice: number };
export const isCommodity = (a: PendingAction): a is CommodityAction => a.kind === 'commodity';

const number = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * A commodity trade event as a pending action; null when the event
 * lacks what a trade needs. A sale reads its quantity (`boxes_total`),
 * never its box list: the terminal's box list follows a stale
 * selection and counts a partly filled box as a full one.
 */
export function fromEvent(event: EventLike, placeCode: string | null): PendingAction | null {
  const p = event.payload;
  if (event.kind === 'transfer') {
    // money received is a sale to prove otherwise, money sent a purchase:
    // Bosun does not tell a trade from a gift — the player dismisses it
    const amount = number(p.amount);
    if (amount === null || amount <= 0) return null;
    if (p.direction !== 'received' && p.direction !== 'sent') return null;
    return {
      kind: 'player',
      eventId: event.id,
      at: event.occurred_at,
      direction: p.direction === 'received' ? 'sell' : 'buy',
      total: amount,
      placeCode,
      materialUuid: null,
      scu: null,
      unitPrice: null,
      shop: '',
      counterparty: typeof p.counterparty === 'string' && p.counterparty ? p.counterparty : null,
      eventIds: [event.id],
    };
  }
  if (event.kind !== 'commodity_trade') return null;
  const materialUuid = typeof p.material_uuid === 'string' ? p.material_uuid : null;
  const total = number(p.total);
  const sold = p.direction === 'sold';
  const scu = sold ? number(p.boxes_total) : number(p.scu);
  if (!materialUuid || total === null || scu === null || scu <= 0) return null;
  if (!sold && p.direction !== 'bought') return null;
  const stated = number(p.unit_price_cscu);
  return {
    kind: 'commodity',
    eventId: event.id,
    at: event.occurred_at,
    direction: sold ? 'sell' : 'buy',
    total,
    placeCode,
    materialUuid,
    scu,
    unitPrice: !sold && stated !== null ? stated * 100 : total / scu,
    shop: typeof p.shop === 'string' ? p.shop : '',
    counterparty: null,
    eventIds: [event.id],
  };
}

/** the game caps one transfer, so a big deal is paid in a quick series */
export const TRANSFER_GROUP_MS = 15 * 60 * 1000;

/**
 * Transfers to or from the same player, in the same direction, each
 * within 15 minutes of the one before, are one deal: one action with
 * the amounts added up, at the first transfer's time and place. A
 * transfer with no name on it is never grouped.
 */
export function groupTransfers(actions: PendingAction[]): PendingAction[] {
  const out: PendingAction[] = [];
  const open = new Map<string, { group: PendingAction; lastAt: number }>();
  for (const a of [...actions].sort((x, y) => x.at.localeCompare(y.at) || x.eventId - y.eventId)) {
    if (a.kind !== 'player' || a.counterparty === null) {
      out.push(a);
      continue;
    }
    const key = `${a.direction}:${a.counterparty}`;
    const at = new Date(a.at).getTime();
    const running = open.get(key);
    if (running && at - running.lastAt <= TRANSFER_GROUP_MS) {
      running.group.total += a.total;
      running.group.eventIds.push(...a.eventIds);
      running.lastAt = at;
      continue;
    }
    const group = { ...a, eventIds: [...a.eventIds] };
    open.set(key, { group, lastAt: at });
    out.push(group);
  }
  return out;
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
  direction: 'buy' | 'sell' | 'donate';
  facility: string;
  traded_at: string;
  lines: Array<{ material_uuid: string | null; quantity: number; unit: string; amount: number | null }>;
}

/**
 * Is this hand-recorded trade the deal the logbook saw? Same
 * direction, a line of the same material and quantity, within a day,
 * the money loosely the same (a bundled line has no money of its own
 * and matches on the rest). A transfer between players has no
 * material: a UEX or Discord trade whose money adds up to it — or,
 * for money SENT, a donation of that money (068).
 */
export function matches(action: PendingAction, trade: TradeLike): boolean {
  if (trade.direction === 'donate') {
    if (isCommodity(action) || action.direction !== 'buy') return false;
    if (Math.abs(new Date(trade.traded_at).getTime() - new Date(action.at).getTime()) > MATCH_WINDOW_MS) return false;
    const given = trade.lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
    return Math.abs(given - action.total) <= action.total * MATCH_TOTAL_TOLERANCE;
  }
  if (trade.direction !== action.direction) return false;
  if (Math.abs(new Date(trade.traded_at).getTime() - new Date(action.at).getTime()) > MATCH_WINDOW_MS) return false;
  const loosely = (amount: number) => Math.abs(amount - action.total) <= action.total * MATCH_TOTAL_TOLERANCE;
  if (!isCommodity(action)) {
    if (trade.facility !== 'uex' && trade.facility !== 'discord') return false;
    return loosely(trade.lines.reduce((sum, l) => sum + (l.amount ?? 0), 0));
  }
  return trade.lines.some(
    (l) =>
      l.material_uuid === action.materialUuid &&
      l.unit === 'scu' &&
      Math.abs(l.quantity - action.scu) <= SCU_EPSILON &&
      (l.amount === null || loosely(l.amount)),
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
  why: 'only' | 'covers' | null;
  /** qualities to offer first: those that could cover the sale */
  candidates: number[];
}

export const HINT_WORDS: Record<NonNullable<QualityHint['why']>, string> = {
  only: 'the only quality you hold of it here',
  covers: 'the only quality you hold enough of',
};

/**
 * A terminal never mixes qualities in one deal, so selling N SCU means
 * at least N SCU of ONE quality was held. `stock`: the material's rows
 * within reach (several rows of one quality add up). The price is no
 * help: a terminal pays the same per SCU whatever the quality.
 */
export function qualityHint(
  action: { scu: number },
  stock: StockLike[],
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
  return { quality: null, why: null, candidates: covering.length > 0 ? covering : qualities };
}

export interface HoldingLike {
  id: number;
  material_uuid: string | null;
  location_uuid: string;
  quality: number | null;
  quantity: number;
  unit: string;
}

export interface SellSeed {
  /** where the sale is drawn from: the place, or where the stock is recorded */
  locationUuid: string | null;
  /** the holding row to fill, when one quality is singled out AND holds enough */
  holdingId: number | null;
  hint: QualityHint;
  /** the stock is recorded at another place than the terminal's */
  elsewhere: boolean;
}

/**
 * What to seed the sell form with. Stock at the terminal's place
 * first; when nothing there could cover the sale and exactly one other
 * place could, that place (the cargo was sold where it was hauled to,
 * the record still has it where it was).
 */
export function sellSeed(
  action: { materialUuid: string; scu: number },
  holdings: HoldingLike[],
  placeUuid: string | null,
): SellSeed {
  const mine = holdings.filter(
    (h) => h.material_uuid === action.materialUuid && h.unit === 'scu' && Number(h.quantity) > 0,
  );
  const seedAt = (locationUuid: string | null, elsewhere: boolean): SellSeed => {
    const rows = mine.filter((h) => h.location_uuid === locationUuid);
    const hint = qualityHint(action, rows.map((r) => ({ quality: r.quality, quantity: Number(r.quantity) })));
    const row = hint.quality === null ? undefined : rows.find((r) => r.quality === hint.quality);
    const enough = row !== undefined && Number(row.quantity) + SCU_EPSILON >= action.scu;
    return { locationUuid, holdingId: enough ? row.id : null, hint, elsewhere };
  };
  const covers = (locationUuid: string): boolean =>
    mine.some((h) => h.location_uuid === locationUuid && h.quality !== null && Number(h.quantity) + SCU_EPSILON >= action.scu);
  if (placeUuid !== null && covers(placeUuid)) return seedAt(placeUuid, false);
  const others = [...new Set(mine.map((h) => h.location_uuid))].filter((l) => l !== placeUuid && covers(l));
  if (others.length === 1) return seedAt(others[0], true);
  return seedAt(placeUuid, false);
}
