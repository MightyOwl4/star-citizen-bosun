/**
 * 045: a UEX marketplace listing fed by a lens line — the pure half.
 * What a feed pushes is an INTEGER in the listing's own measure: whole
 * SCU (cut off or rounded, the owner's preference), boxes (042/044
 * data: a partial box is a box) or pieces. The network half lives in
 * lib/api/uex.ts; the relay edge function holds the credentials.
 */
import type { BoxSpec } from '@/lib/boxes';

export type FeedMeasure = 'scu' | 'boxes' | 'pieces';

/** quantities are kept to three decimals; a float hair under a whole
 * number is that whole number, not one less */
const EPS = 1e-6;
export type StockRounding = 'cut' | 'round';

/** a listing as the public lookup returns it (the fields we use) */
export interface UexListing {
  id: number;
  slug: string;
  title: string;
  /** free text with sub-places: "Kel-To - Teasa Spaceport - Lorville" */
  location: string | null;
  /** scu | box | crate | cscu | unit | … (UEX's vocabulary) */
  unit: string | null;
  quality: number | null;
  in_stock: number;
  is_sold_out: boolean;
  id_item: number | null;
  operation: string | null;
  /** unix seconds, null when the listing never expires */
  date_expiration: number | null;
  user_username: string | null;
  /** v4: the price per `unit`, as UEX returns it (a numeric string) */
  price?: string | number | null;
}

/** a listing's price as a number, null when UEX gives none */
export function listingPrice(l: { price?: string | number | null }): number | null {
  if (l.price === null || l.price === undefined || l.price === '') return null;
  const n = Number(l.price);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export type ListingRef = { id: number } | { slug: string };

/**
 * A pasted reference: a bare id, a URL with `?id=N`, or a listing URL
 * whose last path segment is the slug ("iron-P45wWY4q0f"). null when
 * nothing usable is in the text.
 */
export function parseListingRef(text: string): ListingRef | null {
  const t = text.trim();
  if (t === '') return null;
  if (/^\d+$/.test(t)) return { id: Number(t) };
  // a bare slug ("iron-P45wWY4q0f") before URL parsing, which would
  // read it as a hostname
  if (/^[\w-]+$/.test(t)) return t.includes('-') ? { slug: t } : null;
  let url: URL;
  try {
    url = new URL(t.includes('://') ? t : `https://${t}`);
  } catch {
    return null;
  }
  const qid = url.searchParams.get('id');
  if (qid && /^\d+$/.test(qid)) return { id: Number(qid) };
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  if (/^\d+$/.test(last)) return { id: Number(last) };
  if (/^[\w-]+$/.test(last) && last.includes('-')) return { slug: last };
  return null;
}

/** the measure a fresh tie starts with, from the listing's unit and
 * the line's: a count line sells pieces whatever the ad says */
export function defaultMeasure(listingUnit: string | null, lineUnit: 'scu' | 'count'): FeedMeasure {
  if (lineUnit === 'count') return 'pieces';
  const u = (listingUnit ?? '').toLowerCase();
  if (u === 'box' || u === 'crate') return 'boxes';
  return 'scu';
}

/**
 * The integer to push for a line, or null when it cannot be known
 * (a boxes feed without box data behind the line). A release of
 * nothing is 0 whatever the measure — sold out needs no boxes.
 */
export function feedStock(
  line: { quantity: number; unit: 'scu' | 'count' },
  boxes: readonly BoxSpec[] | undefined,
  measure: FeedMeasure,
  rounding: StockRounding,
): number | null {
  const q = Math.max(0, line.quantity);
  if (q <= 0) return 0;
  switch (measure) {
    case 'boxes': {
      if (!boxes || boxes.length === 0) return null;
      return boxes.reduce((n, b) => n + b.count, 0);
    }
    case 'pieces':
      return Math.floor(q + EPS);
    case 'scu':
    default:
      return rounding === 'round' ? Math.round(q) : Math.floor(q + EPS);
  }
}

/**
 * Why a listing and a line may not belong together — shown as a
 * confirm at tie time, never a refusal: the owner knows their ad.
 */
export function feedMismatch(
  line: { quality: number | null; unit: 'scu' | 'count'; uexItemId: number | null },
  listing: UexListing,
): string[] {
  const out: string[] = [];
  if (listing.operation && listing.operation !== 'sell') {
    out.push(`the listing is a "${listing.operation}" ad, not a sale`);
  }
  if (line.uexItemId !== null && listing.id_item !== null && line.uexItemId !== listing.id_item) {
    out.push('the listing sells a different item than this line');
  }
  if (line.quality !== null && listing.quality !== null && line.quality !== listing.quality) {
    out.push(`the listing says Q${listing.quality}, the line is Q${line.quality}`);
  }
  if (line.unit === 'count' && (listing.unit ?? '').toLowerCase() === 'scu') {
    out.push('the listing counts SCU, this line counts pieces');
  }
  return out;
}

/** the measure as the dialog names it */
export const MEASURE_LABEL: Record<FeedMeasure, string> = {
  scu: 'SCU',
  boxes: 'boxes',
  pieces: 'pcs',
};

// ---- v2: the UEX lens matches listings itself ----------------------------

/** a lens line as the matcher sees it */
export interface MatchLine {
  key: string;
  subjectUuid: string;
  quality: number | null;
  unit: 'scu' | 'count';
  /** the subject's display name, for the title fallback */
  name: string;
  uexItemId: number | null;
  /** 051: the line is a Stash SET — no catalog item, no UEX item id */
  set?: boolean;
}

export interface MatchResult {
  /** listings to tie, with the line and the preset measure */
  add: Array<{ listing: UexListing; line: MatchLine; measure: FeedMeasure }>;
  /** auto feeds whose listing is gone from the live list */
  prune: number[];
  /** live sell listings no line answers for */
  unmatched: UexListing[];
}

/**
 * Listings ↔ lines, by item and exact quality. The item is the
 * catalog's UEX item id when the price sync knows it, else the
 * subject's name inside the listing title. A listing with no quality
 * takes a line only when the subject has exactly one. Fed listings
 * and fed lines are left alone; auto feeds whose listing is no
 * longer live are pruned (a hand tie stays until the owner stops it).
 *
 * 051: a SET line has no item to match by. UEX's "Full Set" items are
 * its own aggregates with no game id, so a set takes a listing whose
 * item is no catalog item (`catalogItemIds` = every UEX id the price
 * sync maps to an item) and whose title contains the set's name. When
 * several lines answer by name, the longest name wins — "Defiance
 * suit" before "Defiance".
 *
 * 067: a listing for stock the player HOLDS but the lens does not
 * show (hidden by a rule, or all of it reserved) is tied too — to the
 * held line, which the lens releases nothing of, so it is fed zero
 * and goes out of stock. Without the tie nothing could ever tell UEX
 * the stock is withdrawn. Only by the catalog's UEX item id and the
 * exact quality: a guess by name must never zero a listing. A listing
 * for something the player does not hold at all stays unmatched.
 */
export function matchListings(
  listings: readonly UexListing[],
  lines: readonly MatchLine[],
  feeds: ReadonlyArray<{ id: number; listing_id: number; subject_uuid: string; quality: number | null; unit: string; auto: boolean }>,
  catalogItemIds: ReadonlySet<number> = new Set(),
  /** what the player holds that the lens does not expose (067) */
  held: readonly MatchLine[] = [],
): MatchResult {
  const live = new Set(listings.map((l) => l.id));
  const fedListings = new Set(feeds.map((f) => f.listing_id));
  const fedLines = new Set(feeds.map((f) => `${f.subject_uuid}:${f.quality ?? 'x'}:${f.unit}`));
  const add: MatchResult['add'] = [];
  const unmatched: UexListing[] = [];
  for (const l of listings) {
    if (l.operation && l.operation !== 'sell') continue;
    if (fedListings.has(l.id)) continue;
    const title = l.title.toLowerCase();
    const named = (ln: MatchLine) => ln.name !== '' && title.includes(ln.name.toLowerCase());
    const bySubject = lines
      .filter(
        (ln) =>
          !fedLines.has(ln.key) &&
          (ln.set
            ? (l.id_item === null || !catalogItemIds.has(l.id_item)) && named(ln)
            : ln.uexItemId !== null && l.id_item !== null
              ? ln.uexItemId === l.id_item
              : named(ln)),
      )
      // an id match is exact; among name matches the most specific leads
      .sort((a, b) => Number(b.uexItemId !== null) - Number(a.uexItemId !== null) || b.name.length - a.name.length);
    const byQuality =
      l.quality === null ? (bySubject.length === 1 ? bySubject : []) : bySubject.filter((ln) => ln.quality === l.quality);
    const line =
      byQuality[0] ??
      (l.quality === null || l.id_item === null
        ? undefined
        : held.find(
            (ln) => !fedLines.has(ln.key) && ln.uexItemId === l.id_item && ln.quality === l.quality,
          ));
    if (!line) {
      unmatched.push(l);
      continue;
    }
    fedLines.add(line.key);
    add.push({ listing: l, line, measure: defaultMeasure(l.unit, line.unit) });
  }
  const prune = feeds.filter((f) => f.auto && !live.has(f.listing_id)).map((f) => f.id);
  return { add, prune, unmatched };
}

/** the places a UEX location text names: "Kel-To - Teasa Spaceport -
 * Lorville" → kel-to, teasa spaceport, lorville (and the whole text) */
export function locationTerms(text: string | null | undefined): string[] {
  const t = (text ?? '').trim().toLowerCase();
  if (t === '') return [];
  const parts = t
    .split(/\s+-\s+|\s+·\s+|\s*,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([t, ...parts])];
}

/** one holding's share of a line's release: what its trace row let out */
export interface PlaceShare {
  holdingId: number;
  quantity: number;
  boxes?: BoxSpec[];
}

/**
 * The release of a line split by holding, from the exposure trace:
 * a boxed row's share is its exposed boxes, an unboxed row's is its
 * exposed steps less what exclude and cap took back. Keyed by the
 * line key (`subject:quality:unit`).
 */
export function exposedByHolding(
  trace: ReadonlyArray<{
    row: { holdingId: number; subjectUuid: string; quality: number | null; unit: 'scu' | 'count' };
    steps: ReadonlyArray<{ action: string; quantity: number }>;
    boxes?: { exposed: BoxSpec[] };
  }>,
): Map<string, PlaceShare[]> {
  const out = new Map<string, PlaceShare[]>();
  for (const t of trace) {
    let quantity: number;
    let boxes: BoxSpec[] | undefined;
    if (t.boxes) {
      boxes = t.boxes.exposed;
      quantity = boxes.reduce((n, b) => n + b.fill * b.count, 0);
    } else {
      quantity = t.steps.reduce(
        (n, s) => (s.action === 'exposed' ? n + s.quantity : s.action === 'hidden' || s.action === 'trimmed' ? n - s.quantity : n),
        0,
      );
    }
    quantity = Math.round(quantity * 1000) / 1000;
    if (quantity <= 0 && !(boxes && boxes.length > 0)) continue;
    const key = `${t.row.subjectUuid}:${t.row.quality ?? 'x'}:${t.row.unit}`;
    const list = out.get(key) ?? [];
    list.push({ holdingId: t.row.holdingId, quantity, ...(boxes ? { boxes } : {}) });
    out.set(key, list);
  }
  return out;
}

/**
 * Which of a line's shares sit at the listing's place: a holding
 * counts when its place, or any parent of it, is one of the terms.
 * `known` = whether any term names a place Bosun has at all; when
 * none does the caller falls back to the whole release and says so.
 */
export function sharesAtPlace(
  shares: readonly PlaceShare[],
  terms: readonly string[],
  placeChainOf: (holdingId: number) => string[],
  knownPlaces: ReadonlySet<string>,
): { known: string | null; shares: PlaceShare[] } {
  // UEX writes specific → general ("Kel-To - Teasa Spaceport - Lorville"):
  // the LAST known term is the broadest place, the one worth naming
  const known = [...terms].reverse().find((t) => knownPlaces.has(t)) ?? null;
  if (known === null) return { known: null, shares: [...shares] };
  const termSet = new Set(terms);
  return {
    known,
    shares: shares.filter((s) => placeChainOf(s.holdingId).some((name) => termSet.has(name))),
  };
}

// ---- v3: one wanted computation for the reconciler, the button, the marks

export interface FeedWanted {
  feed: {
    id: number;
    subject_uuid: string;
    quality: number | null;
    unit: 'scu' | 'count';
    measure: FeedMeasure;
    listing_location: string | null;
    wanted_stock: number | null;
    location_note: string | null;
    /** v4: the owner's floor for this listing, in `measure`; null =
     * the account-wide value floor applies */
    min_stock?: number | null;
    /** v4: the listing's own price per unit, for the value floor */
    listing_price?: number | null;
  };
  /** null = a boxes feed without box data: nothing honest to push */
  wanted: number | null;
  note: string | null;
  /** v4: the honest number before the floor (= wanted unless held) */
  raw: number | null;
  /** v4: why the listing is held at sold out, null when it is not */
  held: string | null;
}

/** the account-wide value floor */
export interface FloorOpts {
  /** aUEC; 0 = no value floor */
  minValueAuec: number;
}

const auec = (n: number) => `${Math.round(n).toLocaleString('en-US')} aUEC`;

/**
 * v4: the floor. A per-listing minimum (in the feed's measure) wins
 * over the account-wide value floor (the number times the listing's
 * own price); a listing under its floor is pushed as sold out. No
 * price known = no value floor to judge.
 */
export function applyFloor(
  feed: { measure: FeedMeasure; min_stock?: number | null; listing_price?: number | null },
  raw: number | null,
  opts: FloorOpts,
): { wanted: number | null; held: string | null } {
  if (raw === null || raw === 0) return { wanted: raw, held: null };
  if (feed.min_stock !== null && feed.min_stock !== undefined) {
    return raw < feed.min_stock
      ? { wanted: 0, held: `under the ${feed.min_stock} ${MEASURE_LABEL[feed.measure]} minimum` }
      : { wanted: raw, held: null };
  }
  const price = feed.listing_price ?? null;
  if (opts.minValueAuec > 0 && price !== null && raw * price < opts.minValueAuec) {
    return { wanted: 0, held: `under the ${auec(opts.minValueAuec)} minimum (${auec(raw * price)} listed)` };
  }
  return { wanted: raw, held: null };
}

export interface PlaceIndex {
  chainOf: (holdingId: number) => string[];
  known: ReadonlySet<string>;
}

/** a holding's place and its parents, by name, from the locations
 * catalog (name + parent_name) and the holdings' location uuids */
export function placeChainBuilder(
  locations: ReadonlyArray<{ uuid: string; name: string; parent_name: string | null }>,
  holdings: ReadonlyArray<{ id: number; location_uuid: string }>,
): PlaceIndex {
  const byUuid = new Map(locations.map((l) => [l.uuid, l]));
  const byName = new Map(locations.map((l) => [l.name.toLowerCase(), l]));
  const holdingPlace = new Map(holdings.map((h) => [h.id, h.location_uuid]));
  return {
    known: new Set(locations.map((l) => l.name.toLowerCase())),
    chainOf: (holdingId) => {
      const chain: string[] = [];
      let cur = byUuid.get(holdingPlace.get(holdingId) ?? '');
      let guard = 0;
      while (cur && guard++ < 8) {
        chain.push(cur.name.toLowerCase());
        cur = cur.parent_name ? byName.get(cur.parent_name.toLowerCase()) : undefined;
      }
      return chain;
    },
  };
}

/** a feed's line: subject, exact quality, unit — the key every wanted
 * computation (and 071's craftable extras) agrees on */
export const wantedLineKey = (subject: string, quality: number | null, unit: string) =>
  `${subject}:${quality ?? 'x'}:${unit}`;

/**
 * Every feed's wanted integer from the lens's exposure. A line the
 * lens no longer exposes is sold out (0). With the location
 * preference on, a listing counts the stock at its own place when
 * the place is known, the whole release (and a note) when not.
 */
export function feedWantedList(
  feeds: ReadonlyArray<FeedWanted['feed']>,
  exposure: {
    exposed: ReadonlyArray<{ subjectUuid: string; quality: number | null; quantity: number; unit: 'scu' | 'count' }>;
    trace: Parameters<typeof exposedByHolding>[0];
  },
  places: PlaceIndex,
  opts: {
    rounding: StockRounding;
    locationOnly: boolean;
    minValueAuec?: number;
    /** 071: items a UEX wish can craft, by line — added to what the
     * lens releases (they are made, not stored: no place, no boxes) */
    craftable?: ReadonlyMap<string, number>;
  },
): FeedWanted[] {
  const floor: FloorOpts = { minValueAuec: opts.minValueAuec ?? 0 };
  const out = (feed: FeedWanted['feed'], released: number | null, releasedNote: string | null): FeedWanted => {
    const more =
      feed.unit === 'count' && feed.measure === 'pieces'
        ? (opts.craftable?.get(wantedLineKey(feed.subject_uuid, feed.quality, feed.unit)) ?? 0)
        : 0;
    const raw = released === null || more === 0 ? released : released + more;
    const note = more === 0 ? releasedNote : [releasedNote, `+${more} craftable`].filter(Boolean).join(' · ');
    return { feed, raw, note, ...applyFloor(feed, raw, floor) };
  };
  const byHolding = exposedByHolding(exposure.trace);
  // the lines, with the boxes behind them merged across holdings
  const lines = new Map<string, { quantity: number; unit: 'scu' | 'count'; boxes?: BoxSpec[] }>();
  for (const l of exposure.exposed) {
    const key = wantedLineKey(l.subjectUuid, l.quality, l.unit);
    const shares = byHolding.get(key) ?? [];
    const boxes = shares.flatMap((s) => s.boxes ?? []);
    lines.set(key, { quantity: l.quantity, unit: l.unit, ...(boxes.length > 0 ? { boxes } : {}) });
  }
  return feeds.map((f) => {
    const key = wantedLineKey(f.subject_uuid, f.quality, f.unit);
    const line = lines.get(key);
    if (!line) return out(f, 0, null);
    if (!opts.locationOnly) return out(f, feedStock(line, line.boxes, f.measure, opts.rounding), null);
    const terms = locationTerms(f.listing_location);
    const at = sharesAtPlace(byHolding.get(key) ?? [], terms, places.chainOf, places.known);
    if (at.known === null) {
      return out(
        f,
        feedStock(line, line.boxes, f.measure, opts.rounding),
        terms.length === 0 ? 'listing names no place — whole release' : 'place not recognised — whole release',
      );
    }
    const quantity = at.shares.reduce((n, s) => n + s.quantity, 0);
    const boxes = at.shares.flatMap((s) => s.boxes ?? []);
    return out(
      f,
      feedStock({ quantity, unit: line.unit }, boxes.length > 0 ? boxes : undefined, f.measure, opts.rounding),
      `at ${at.known}`,
    );
  });
}

/** the feeds that fall into each (subject, tier) cell of a tier grid */
export function feedsByCell<T extends { subject_uuid: string; quality: number | null }>(
  feeds: readonly T[],
  tierOf: (quality: number) => number,
): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const f of feeds) {
    if (f.quality === null) continue;
    const key = `${f.subject_uuid}:${tierOf(f.quality)}`;
    out.set(key, [...(out.get(key) ?? []), f]);
  }
  return out;
}
