/**
 * Logbook section (feature 059): the pure half of its summaries —
 * folding a ranking into pie slices, and adding up what the refinery
 * log and the trade log already hold. Nothing here fetches.
 */

export interface Slice {
  key: string;
  label: string;
  value: number;
}

/** A pie reads up to this many named slices; the rest fold into Other. */
export const PIE_SLICES = 7;
export const OTHER_KEY = '__other';

/**
 * The biggest `max` rows by value, then "Other" for the remainder. A
 * lone leftover stays itself — "Other" standing for one thing hides a
 * name for nothing. Rows without a positive value are dropped.
 */
export function topSlices(rows: readonly Slice[], max: number = PIE_SLICES): Slice[] {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  if (sorted.length <= max + 1) return sorted;
  const rest = sorted.slice(max);
  return [
    ...sorted.slice(0, max),
    { key: OTHER_KEY, label: `Other (${rest.length})`, value: rest.reduce((sum, r) => sum + r.value, 0) },
  ];
}

/** 0.1234 of the whole → "12%"; a sliver is "<1%", never "0%". */
export function shareWords(value: number, total: number): string {
  if (total <= 0 || value <= 0) return '0%';
  const pct = (value / total) * 100;
  if (pct < 1) return '<1%';
  return `${Math.round(pct)}%`;
}

/** the short window of the period switches */
export const MONTH_DAYS = 30;

/** The start of a period, as a timestamp; null = all time. 'recent' is
 * the logbook's window (`days`), 'month' the last 30 days. */
export function sinceOf(period: 'month' | 'recent' | 'all', days: number, now: number = Date.now()): number | null {
  return period === 'all' ? null : now - (period === 'month' ? MONTH_DAYS : days) * 86_400_000;
}

// ---- refined material --------------------------------------------------

export interface YieldLike {
  material_uuid: string;
  yield_cscu: number;
  captured_at: string;
}

export interface RefinedRow {
  materialUuid: string;
  scu: number;
  /** how many yield rows (order lines) it came from */
  lines: number;
}

/** Refined SCU per material across all qualities, biggest first. */
export function refinedTotals(yields: readonly YieldLike[], since: number | null): RefinedRow[] {
  const by = new Map<string, RefinedRow>();
  for (const y of yields) {
    if (since !== null && new Date(y.captured_at).getTime() < since) continue;
    const row = by.get(y.material_uuid) ?? { materialUuid: y.material_uuid, scu: 0, lines: 0 };
    row.scu += Number(y.yield_cscu) / 100;
    row.lines += 1;
    by.set(y.material_uuid, row);
  }
  return [...by.values()].sort((a, b) => b.scu - a.scu);
}

// ---- trade earnings ----------------------------------------------------

export interface EarnerTrade {
  direction: 'buy' | 'sell' | 'donate';
  traded_at: string;
  lines: ReadonlyArray<{
    material_uuid: string | null;
    item_uuid: string | null;
    quantity: number;
    unit: 'scu' | 'count';
    amount: number | null;
    /** 070: a bundle line that paid for whole sets */
    set_name?: string | null;
  }>;
}

/** 070: a sold set's row key — by the name the sale recorded */
export const SET_KEY_PREFIX = 'set:';

export const BUNDLE_KEY = '__bundle';

export interface EarnerRow {
  /** the material's or item's uuid, or BUNDLE_KEY for bundle prices */
  key: string;
  subject: 'material' | 'item' | 'bundle' | 'set';
  unit: 'scu' | 'count';
  soldQty: number;
  earned: number;
  boughtQty: number;
  spent: number;
}

/**
 * aUEC earned per item from sales, with what buying the same item
 * cost beside it — biggest earner first. A line without a price of
 * its own (it rode in a bundle, 047) counts nothing: the bundle's
 * total is its own row.
 */
export function earners(trades: readonly EarnerTrade[], since: number | null): EarnerRow[] {
  const by = new Map<string, EarnerRow>();
  for (const t of trades) {
    if (since !== null && new Date(t.traded_at).getTime() < since) continue;
    // a donation earned nothing and bought nothing (068)
    if (t.direction === 'donate') continue;
    for (const l of t.lines) {
      if (l.amount === null) continue;
      const set = l.material_uuid === null && l.item_uuid === null ? (l.set_name ?? null) : null;
      const key = l.material_uuid ?? l.item_uuid ?? (set !== null ? SET_KEY_PREFIX + set : BUNDLE_KEY);
      const row =
        by.get(key) ??
        ({
          key,
          subject: l.material_uuid ? 'material' : l.item_uuid ? 'item' : set !== null ? 'set' : 'bundle',
          unit: l.unit,
          soldQty: 0,
          earned: 0,
          boughtQty: 0,
          spent: 0,
        } satisfies EarnerRow);
      const qty = key === BUNDLE_KEY ? 0 : Number(l.quantity);
      if (t.direction === 'sell') {
        row.soldQty += qty;
        row.earned += Number(l.amount);
      } else {
        row.boughtQty += qty;
        row.spent += Number(l.amount);
      }
      by.set(key, row);
    }
  }
  return [...by.values()].sort((a, b) => b.earned - a.earned || b.spent - a.spent);
}

// ---- balance over time -------------------------------------------------

export interface BalanceDay {
  /** YYYY-MM-DD, UTC */
  day: string;
  opening: number;
  low: number;
  high: number;
  closing: number;
  /** balance readings — on an estimated day, the movements undone */
  readings: number;
  /** 061: worked back from the logbook's aUEC movements, not read */
  estimated?: boolean;
}

/**
 * The estimated days (061) in front of the read ones. Estimates end
 * where readings begin: a day both have is the read day, opened where
 * the estimate opened it and still marked — part of it was not read.
 */
export function mergeEstimated(read: readonly BalanceDay[], estimated: readonly BalanceDay[]): BalanceDay[] {
  if (read.length === 0) return [];
  const first = read[0];
  const before = estimated.filter((d) => d.day < first.day).map((d) => ({ ...d, estimated: true }));
  const same = estimated.find((d) => d.day === first.day);
  if (!same) return [...before, ...read];
  const joined: BalanceDay = {
    ...first,
    opening: same.opening,
    low: Math.min(first.low, same.low),
    high: Math.max(first.high, same.high),
    readings: first.readings + same.readings,
    estimated: true,
  };
  return [...before, joined, ...read.slice(1)];
}

const DAY_MS = 86_400_000;
export const dayMs = (day: string): number => new Date(`${day}T00:00:00Z`).getTime();

/**
 * A day opens where the previous reading left the balance, not at its
 * own first reading: a reading is written when the balance CHANGES,
 * so the day's first reading is already past its first move. Chained
 * this way that move belongs to the day (and its low/high), and a
 * drop between two days shows as a falling candle instead of
 * vanishing between them.
 */
export function chainDays(days: readonly BalanceDay[]): BalanceDay[] {
  let previous: number | null = null;
  return days.map((d) => {
    const opening = previous ?? d.opening;
    previous = d.closing;
    return { ...d, opening, low: Math.min(d.low, opening), high: Math.max(d.high, opening) };
  });
}

/** What a candle draws: a day's, or a finer bucket's (00116). */
export type Candle = Omit<BalanceDay, 'day'>;

export interface SeriesDay {
  /** the slot's start: UTC midnight of the day, or a bucket's wall clock stamped as UTC */
  ms: number;
  /** the balance the slot ended on — carried over on one without readings */
  closing: number;
  /** the slot's own readings; null = nothing was read (not played) */
  played: Candle | null;
}

export interface BalanceBucket extends Candle {
  /** the bucket's start on the player's clock, stamped as UTC */
  ms: number;
}

/**
 * One slot per bucket for the `slots` buckets that end at `end`. The
 * buckets already open at the previous point's balance, so the stretch
 * before the first one sits at `carry` — or is left out when `carry`
 * is null (the readings begin inside the window: nothing came before).
 */
export function bucketSeries(
  buckets: readonly BalanceBucket[],
  o: { step: number; end: number; slots: number; carry: number | null },
): SeriesDay[] {
  const last = Math.floor(o.end / o.step) * o.step;
  const start = last - (o.slots - 1) * o.step;
  const inside = buckets.filter((b) => b.ms >= start && b.ms <= last);
  const by = new Map(inside.map((b) => [b.ms, b]));
  const from = o.carry !== null ? start : inside.length > 0 ? inside[0].ms : null;
  if (from === null) return [];
  const out: SeriesDay[] = [];
  let closing = o.carry ?? inside[0].opening;
  for (let ms = from; ms <= last; ms += o.step) {
    const played = by.get(ms) ?? null;
    if (played) closing = played.closing;
    out.push({ ms, closing, played });
  }
  return out;
}

/**
 * One point per calendar day from the first reading to today: a day
 * without readings keeps the last closing balance, so the line runs
 * flat across the days the game was not played.
 */
export function dailySeries(days: readonly BalanceDay[], today: number = Date.now()): SeriesDay[] {
  if (days.length === 0) return [];
  const by = new Map(days.map((d) => [dayMs(d.day), d]));
  const first = dayMs(days[0].day);
  const last = Math.max(dayMs(days[days.length - 1].day), Math.floor(today / DAY_MS) * DAY_MS);
  const out: SeriesDay[] = [];
  let closing = days[0].opening;
  for (let ms = first; ms <= last; ms += DAY_MS) {
    const played = by.get(ms) ?? null;
    if (played) closing = played.closing;
    out.push({ ms, closing, played });
  }
  return out;
}

/**
 * The last `span` days of a daily series (all of it when it is
 * shorter), and the value range they cover with a little air — the
 * plot fits what is on screen, as a trading chart does.
 */
export function seriesWindow(series: readonly SeriesDay[], span: number) {
  const shown = series.slice(-span);
  const lo = Math.min(...shown.map((d) => (d.played ? d.played.low : d.closing)));
  const hi = Math.max(...shown.map((d) => (d.played ? d.played.high : d.closing)));
  const pad = hi === lo ? Math.max(1, hi * 0.1) : (hi - lo) * 0.08;
  return { shown, y0: Math.max(0, lo - pad), y1: hi + pad };
}

/** Three or four round values across a range, for the y axis. */
export function niceTicks(y0: number, y1: number, want = 4): number[] {
  const span = y1 - y0;
  if (span <= 0) return [y0];
  const raw = span / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
  return ticks;
}

// ---- playtime (060) ------------------------------------------------------

export interface PlayDay {
  /** YYYY-MM-DD in the player's zone: the day its sessions STARTED */
  day: string;
  sessions: number;
  seconds: number;
  /** the longest single session of the day, seconds */
  longest: number;
}

export interface PlaySlot {
  ms: number;
  /** null = the game was not started that day */
  played: PlayDay | null;
}

/** One slot per calendar day from the first played day to today. */
export function playSeries(days: readonly PlayDay[], today: number = Date.now()): PlaySlot[] {
  if (days.length === 0) return [];
  const by = new Map(days.map((d) => [dayMs(d.day), d]));
  const first = dayMs(days[0].day);
  const last = Math.max(dayMs(days[days.length - 1].day), Math.floor(today / DAY_MS) * DAY_MS);
  const out: PlaySlot[] = [];
  for (let ms = first; ms <= last; ms += DAY_MS) out.push({ ms, played: by.get(ms) ?? null });
  return out;
}

export interface PlaySummary {
  span: number;
  seconds: number;
  sessions: number;
  daysPlayed: number;
  longest: number;
}

/** The last `span` days, today included: what was played in them. */
export function playSummary(days: readonly PlayDay[], span: number, today: number = Date.now()): PlaySummary {
  const from = Math.floor(today / DAY_MS) * DAY_MS - (span - 1) * DAY_MS;
  const inside = days.filter((d) => dayMs(d.day) >= from);
  return {
    span,
    seconds: inside.reduce((sum, d) => sum + d.seconds, 0),
    sessions: inside.reduce((sum, d) => sum + d.sessions, 0),
    daysPlayed: inside.filter((d) => d.seconds > 0 || d.sessions > 0).length,
    longest: inside.reduce((max, d) => Math.max(max, d.longest), 0),
  };
}

/** 12600 → "3 h 30 min", 2700 → "45 min", 7200 → "2 h", 20 → "under a minute". */
export function durationWords(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return seconds > 0 ? 'under a minute' : '0 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
