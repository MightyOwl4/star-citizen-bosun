/**
 * The UEX monitor (072), the pure part: what a watch is, how it is
 * said in one line, how a UEX marketplace link is read into one and
 * built from one, how long a watch has left, what a tier allows, and
 * how a batch of hits is said in one notice.
 *
 * A watch is a saved filter over UEX's newest listings. Matching is
 * the database's (migration 00128); nothing here decides a hit.
 */

import { uexCategoryName } from './uexCategories';

export type WatchOperation = 'sell' | 'buy';
/** minutes between two checks; 1 = immediate (tier 3) */
export type WatchPace = 1 | 15 | 30 | 60;

/** the fields a player sets */
export interface WatchDraft {
  name: string | null;
  uex_item_id: number | null;
  /** Bosun's own id of the good, for its name; null for a words-only watch */
  item_uuid: string | null;
  words: string | null;
  /** one UEX marketplace category (uexCategories.ts); null = any */
  id_category: number | null;
  operation: WatchOperation;
  quality_min: number | null;
  quality_max: number | null;
  price_max: number | null;
  id_star_system: number | null;
  pace_min: WatchPace;
}

export interface UexWatch extends WatchDraft {
  id: number;
  expires_at: string;
  created_at: string;
}

export interface WatchHit {
  id: number;
  watch_id: number;
  listing_id: number;
  slug: string;
  title: string;
  operation: string;
  quality: number | null;
  price: number | null;
  unit: string | null;
  currency: string | null;
  location: string | null;
  listed_at: string | null;
  found_at: string;
  seen_at: string | null;
}

export const EMPTY_DRAFT: WatchDraft = {
  name: null,
  uex_item_id: null,
  item_uuid: null,
  words: null,
  id_category: null,
  operation: 'sell',
  quality_min: null,
  quality_max: null,
  price_max: null,
  id_star_system: null,
  pace_min: 30,
};

/** UEX's own ids, read from its filter (2026-12-25) */
export const STAR_SYSTEMS: ReadonlyArray<{ id: number; name: string }> = [
  { id: 68, name: 'Stanton' },
  { id: 64, name: 'Pyro' },
  { id: 55, name: 'Nyx' },
];

export const WORDS_MAX = 60;
export const NAME_MAX = 40;
export const WATCH_DAYS = 7;
const UEX_SITE = 'https://uexcorp.space';

export const paceLabel = (p: number): string => (p === 1 ? 'immediate' : `every ${p} min`);
const systemName = (id: number | null): string | null =>
  id === null ? null : (STAR_SYSTEMS.find((s) => s.id === id)?.name ?? `system ${id}`);
const whole = (n: number): string => Math.round(n).toLocaleString('en-US');

/** the quality part of a summary: "q950+", "≤ q500", "q900–1000", "q1000" */
function qualityText(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return min === max ? `q${min}` : `q${min}–${max}`;
  return min !== null ? `q${min}+` : `≤ q${max}`;
}

/** what a watch looks for, in one line. `itemName` is the good's name
 * when the watch names one (null = not in this game build) */
export function watchSummary(w: WatchDraft, itemName: string | null): string {
  const what =
    w.uex_item_id !== null ? (itemName ?? `UEX item ${w.uex_item_id}`) : null;
  const words = w.words?.trim() ? `“${w.words.trim()}”` : null;
  return [
    [what, words].filter(Boolean).join(' + '),
    w.id_category !== null ? uexCategoryName(w.id_category) : null,
    qualityText(w.quality_min, w.quality_max),
    w.price_max !== null ? `≤ ${whole(w.price_max)}` : null,
    systemName(w.id_star_system),
    w.operation === 'buy' ? 'wanted to buy' : 'for sale',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** why a draft cannot be saved, in words; null = fine. The database
 * holds the same rules (and the tier's) — this says them first. */
export function watchProblem(w: WatchDraft): string | null {
  const words = w.words?.trim() ?? '';
  if (w.uex_item_id === null && words.length < 3) {
    return 'Pick a good, or type at least three letters that must be in the listing’s title.';
  }
  if (words.length > WORDS_MAX) return `The words are ${WORDS_MAX} characters at most.`;
  if ((w.name?.trim().length ?? 0) > NAME_MAX) return `The name is ${NAME_MAX} characters at most.`;
  for (const q of [w.quality_min, w.quality_max]) {
    if (q !== null && (!Number.isInteger(q) || q < 0 || q > 1000)) return 'A quality is a whole number from 0 to 1000.';
  }
  if (w.quality_min !== null && w.quality_max !== null && w.quality_min > w.quality_max) {
    return 'The lowest quality is above the highest.';
  }
  if (w.price_max !== null && !(w.price_max > 0)) return 'The highest price must be above zero.';
  return null;
}

/** a draft as the table takes it: blanks to null, text trimmed */
export function cleanDraft(w: WatchDraft): WatchDraft {
  const t = (s: string | null) => (s?.trim() ? s.trim() : null);
  return { ...w, name: t(w.name), words: t(w.words) };
}

// ---- UEX links ---------------------------------------------------------

export interface ParsedLink {
  /** the parts a watch has, as far as the link carries them */
  fields: Partial<WatchDraft>;
  /** link parts a watch has no use for, by UEX's own names */
  ignored: string[];
  /** the link cannot become a watch, and why */
  problem: string | null;
}

/** link parts that are there but say nothing (UEX writes them empty) */
const EMPTY_OK = new Set(['page', 'mode', 'favorites', 'only_my_listings', 'set_lang', 'is_kiosk']);

const wholeIn = (v: string, lo: number, hi: number): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

/**
 * A UEX marketplace search link read into a watch's fields. Parameter
 * names are UEX's own, read from its filter controls on 2026-12-25:
 * search, type, operation, id_item, quality_start/end, price_end,
 * id_star_system. Everything else a link can carry (sort, language,
 * seller, unit, …) is returned as ignored, never silently dropped.
 */
export function parseUexLink(text: string): ParsedLink {
  const none = (problem: string): ParsedLink => ({ fields: {}, ignored: [], problem });
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return none('That is not a link.');
  }
  if (!/^(www\.)?uexcorp\.(space|uk)$/.test(url.hostname)) return none('That is not a UEX link.');
  if (!/^\/marketplace\/home(\/|$)/.test(url.pathname)) {
    return none('That is not a marketplace search: copy the link of a search on UEX’s Marketplace page.');
  }
  const fields: Partial<WatchDraft> = {};
  const ignored: string[] = [];
  // the path form: …/home/id_category/36/
  const inPath = /\/id_category\/(\d+)/.exec(url.pathname);
  const pathCategory = inPath ? wholeIn(inPath[1], 1, 1_000_000) : null;
  if (pathCategory !== null) fields.id_category = pathCategory;

  for (const [key, raw] of url.searchParams) {
    const v = raw.trim();
    if (v === '') continue;
    switch (key) {
      case 'search':
        fields.words = v.slice(0, WORDS_MAX);
        break;
      case 'type':
        if (v !== 'item') return none('Only goods can be watched — this link searches services or contracts.');
        break;
      case 'operation':
        if (v !== 'sell' && v !== 'buy') {
          return none('Only listings that want to sell or to buy can be watched — this link asks for rentals or swaps.');
        }
        fields.operation = v;
        break;
      case 'id_item': {
        const n = wholeIn(v, 1, 2_000_000_000);
        if (n !== null) fields.uex_item_id = n;
        break;
      }
      case 'quality_start': {
        const n = wholeIn(v, 0, 1000);
        if (n !== null && n > 0) fields.quality_min = n;
        break;
      }
      case 'quality_end': {
        const n = wholeIn(v, 0, 1000);
        if (n !== null && n > 0) fields.quality_max = n;
        break;
      }
      case 'price_end': {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) fields.price_max = n;
        break;
      }
      case 'id_category': {
        const n = wholeIn(v, 1, 1_000_000);
        if (n !== null) fields.id_category = n;
        break;
      }
      case 'id_star_system': {
        const n = wholeIn(v, 1, 100_000);
        if (n !== null) fields.id_star_system = n;
        break;
      }
      default:
        if (!EMPTY_OK.has(key) && !ignored.includes(key)) ignored.push(key);
    }
  }
  if (fields.uex_item_id === undefined && (fields.words?.trim().length ?? 0) < 3) {
    return { fields, ignored, problem: 'The link names no good and no search words — nothing would narrow the watch.' };
  }
  return { fields, ignored, problem: null };
}

/** UEX's own search with a watch's filters, newest first. A watch on
 * a good carries its UEX item id; the good's name rides along as the
 * search text so the page reads right. */
export function uexSearchLink(w: WatchDraft, itemName: string | null): string {
  const q = new URLSearchParams();
  const search = [w.uex_item_id !== null ? itemName : null, w.words?.trim() || null].filter(Boolean).join(' ');
  if (search) q.set('search', search);
  q.set('type', 'item');
  q.set('operation', w.operation);
  if (w.uex_item_id !== null) q.set('id_item', String(w.uex_item_id));
  if (w.id_category !== null) q.set('id_category', String(w.id_category));
  if (w.quality_min !== null) q.set('quality_start', String(w.quality_min));
  if (w.quality_max !== null) q.set('quality_end', String(w.quality_max));
  if (w.price_max !== null) q.set('price_end', String(w.price_max));
  if (w.id_star_system !== null) q.set('id_star_system', String(w.id_star_system));
  q.set('sort', 'date_desc');
  return `${UEX_SITE}/marketplace/home/?${q.toString()}`;
}

/** one listing on UEX */
export const uexListingLink = (slug: string): string =>
  `${UEX_SITE}/marketplace/item/info/${encodeURIComponent(slug)}/`;

// ---- time --------------------------------------------------------------

export interface TimeLeft {
  active: boolean;
  /** under a day left: worth a mark */
  soon: boolean;
  text: string;
}

/** how long a watch still runs: "6 d 3 h", "5 h", "12 min", "lapsed" */
export function timeLeft(expiresAt: string, now: number): TimeLeft {
  const ms = new Date(expiresAt).getTime() - now;
  if (!(ms > 0)) return { active: false, soon: false, text: 'lapsed' };
  const min = Math.floor(ms / 60_000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const text = d > 0 ? `${d} d${h > 0 ? ` ${h} h` : ''}` : h > 0 ? `${h} h` : `${Math.max(1, min)} min`;
  return { active: true, soon: ms < 24 * 60 * 60_000, text };
}

/** "40 s ago", "12 min ago", "3 h ago", "2 d ago" */
export function ago(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 90 * 60) return `${Math.round(s / 60)} min ago`;
  if (s < 36 * 3600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

// ---- tiers -------------------------------------------------------------

export interface TierClaim {
  tier: number;
  account_days: number;
  holds: boolean;
  active_weeks: number;
  desktop_weeks: number;
}

export const TIER_WATCHES: Record<number, number> = { 1: 3, 2: 10, 3: 20 };

export interface TierInfo {
  tier: number;
  watches: number;
  immediate: boolean;
  /** what the next tier takes, with where the player stands; null at the top */
  next: string | null;
}

/** what a tier allows and what the next one takes. A tier is a flag:
 * once reached it stays (the database never lowers it). */
export function tierInfo(c: TierClaim): TierInfo {
  const tier = c.tier >= 3 ? 3 : c.tier === 2 ? 2 : 1;
  const desktop =
    `Tier 3 (20 watches, the immediate pace): the desktop app on at least 2 days a week ` +
    `for 4 weeks running — ${Math.min(c.desktop_weeks, 4)} of 4 weeks so far.`;
  let next: string | null = null;
  if (tier === 1) {
    const missing = [
      c.account_days < 28 ? `an account 4 weeks old (${Math.max(0, c.account_days)} days so far)` : null,
      c.holds ? null : 'something in it — materials, a wish or a ship',
      c.active_weeks < 2 ? `changes in 2 of the last 4 weeks (${c.active_weeks} so far)` : null,
    ].filter(Boolean);
    next = `Tier 2 (10 watches) takes ${missing.length > 0 ? missing.join(', ') : 'nothing more — reload'}. ${desktop}`;
  } else if (tier === 2) {
    next = desktop;
  }
  return { tier, watches: TIER_WATCHES[tier], immediate: tier === 3, next };
}

// ---- notices -----------------------------------------------------------

export interface HitNotice {
  title: string;
  body: string;
  /** the one listing to open, when there is exactly one */
  slug: string | null;
}

const priceText = (h: Pick<WatchHit, 'price' | 'unit' | 'currency'>): string | null =>
  h.price === null ? null : `${whole(h.price)} ${h.currency ?? 'aUEC'}${h.unit ? `/${h.unit}` : ''}`;

/** what a hit says about itself: "q1000 · 4,200 aUEC/scu · Lorville" */
export function hitLine(h: WatchHit): string {
  return [h.quality !== null ? `q${h.quality}` : null, priceText(h), h.location].filter(Boolean).join(' · ');
}

const time = (iso: string | null): number => (iso ? new Date(iso).getTime() : 0);

/** a watch's hits as they are shown: the last found on top; what one
 * check found together, by the listing's own date. */
export function newestFirst(hits: readonly WatchHit[]): WatchHit[] {
  return [...hits].sort(
    (a, b) => time(b.found_at) - time(a.found_at) || time(b.listed_at) - time(a.listed_at) || b.id - a.id,
  );
}

/** a hit's two ages: "listed 3 h ago · found 2 min ago". Both are said
 * because they differ — UEX reviews a listing before it shows, so one
 * found a moment ago may have been listed hours before. A listing
 * without a date says only when it was found. */
export function hitAges(h: WatchHit, now: number): string {
  return [h.listed_at ? `listed ${ago(h.listed_at, now)}` : null, `found ${ago(h.found_at, now)}`]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Any number of new hits as ONE notice (never a burst): one watch
 * names itself and its best offer, several are counted together.
 * `nameOf` gives a watch's own line. Null when there is nothing new.
 */
export function foldHits(hits: readonly WatchHit[], nameOf: (watchId: number) => string): HitNotice | null {
  if (hits.length === 0) return null;
  const watches = [...new Set(hits.map((h) => h.watch_id))];
  const listings = new Set(hits.map((h) => h.listing_id)).size;
  const many = (n: number, one: string) => `${n} new ${one}${n === 1 ? '' : 's'}`;
  if (watches.length > 1) {
    return {
      title: 'UEX monitor',
      body: `${many(listings, 'listing')} on ${watches.length} watches`,
      slug: null,
    };
  }
  const name = nameOf(watches[0]);
  if (hits.length === 1) {
    const h = hits[0];
    return { title: `UEX monitor — ${name}`, body: [h.title, hitLine(h)].filter(Boolean).join(' — '), slug: h.slug };
  }
  // the best of several: the cheapest offer for sale, the highest bid to buy
  const priced = hits.filter((h) => h.price !== null);
  const buy = hits[0].operation === 'buy';
  const best = priced.sort((a, b) => (buy ? b.price! - a.price! : a.price! - b.price!))[0];
  return {
    title: `UEX monitor — ${name}`,
    body: `${many(hits.length, 'listing')}${best ? `, ${buy ? 'up to' : 'from'} ${priceText(best)}` : ''}`,
    slug: null,
  };
}
