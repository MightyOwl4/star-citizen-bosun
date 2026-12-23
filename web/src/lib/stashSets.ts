/**
 * Stash sets (051, pure): a set is a named LIST of Stash lines (item +
 * quality), one of each — never a claim on units, exactly like a
 * located kit (046). What is computed here is its STANDING: how many
 * complete sets the free pieces make, place by place.
 *
 * Complete is per location (decision 1): one free unit of every piece
 * at the same place. A line belongs to one set at most (00099), so
 * sets never compete for a unit and each standing is independent.
 */

export interface StashSetPiece {
  itemUuid: string;
  quality: number | null;
}

export interface StashSet {
  id: string;
  name: string;
  pieces: StashSetPiece[];
}

/** a holding's free units (not mounted, not worn), kit-listed ones
 * told apart — the shape the Stash shelf hands a lens */
export interface FreeUnits {
  holdingId: number;
  itemUuid: string;
  quality: number | null;
  locationUuid: string;
  /** free and listed by no stored kit */
  loose: number;
  /** free, listed by a stored kit */
  kit: number;
}

export interface SetAtPlace {
  locationUuid: string;
  /** complete sets here */
  complete: number;
  /** of those, the ones that need a kit-listed piece */
  kit: number;
  /** free units per piece, parallel to `set.pieces` */
  have: number[];
  /** the holding of the first piece present — a real place to hang
   * the set's stock row on */
  anchorHoldingId: number;
}

export interface SetStanding {
  set: StashSet;
  /** the quality every piece shares, null when they differ (or have none) */
  quality: number | null;
  /** complete sets over all places */
  complete: number;
  /** every place holding at least one piece, complete or not */
  places: SetAtPlace[];
}

export interface SetStandings {
  standings: SetStanding[];
  /** the units complete sets take off each holding */
  taken: Map<number, { loose: number; kit: number }>;
}

/**
 * 070: the set a sale's bundle IS, when it is one — the lines given
 * (the picks that ride in the bundle) are exactly N whole copies of
 * one set: every piece of it, N of each, and nothing else. Two kinds
 * of set, or a set with extras, are no set: one total cannot be split.
 */
export function wholeSetsOf(
  sets: readonly StashSet[],
  lines: ReadonlyArray<{ itemUuid: string | null; quality: number | null; take: number }>,
): { name: string; count: number } | null {
  if (lines.length < 2) return null;
  const n = lines[0].take;
  if (!Number.isInteger(n) || n < 1 || lines.some((l) => l.itemUuid === null || l.take !== n)) return null;
  const keys = new Set(lines.map((l) => lineKeyOf(l.itemUuid!, l.quality)));
  if (keys.size !== lines.length) return null;
  const set = sets.find(
    (s) => s.pieces.length === keys.size && s.pieces.every((p) => keys.has(lineKeyOf(p.itemUuid, p.quality))),
  );
  return set ? { name: set.name, count: n } : null;
}

export const lineKeyOf = (itemUuid: string, quality: number | null): string => `${itemUuid}|${quality ?? ''}`;

/** the quality a set's pieces share — what a quality window can match */
export function setQuality(set: StashSet): number | null {
  const first = set.pieces[0]?.quality ?? null;
  return set.pieces.every((p) => (p.quality ?? null) === first) ? first : null;
}

/**
 * Stand every set against the free units. A set of fewer than two
 * pieces is no set and stands nowhere. Loose units go into sets
 * first; a set that can only be completed with a kit-listed piece is
 * counted in `kit`.
 */
export function standSets(sets: readonly StashSet[], units: readonly FreeUnits[]): SetStandings {
  // line → place → the holdings there (the merge key makes it one, but
  // nothing here depends on that)
  const byLine = new Map<string, Map<string, FreeUnits[]>>();
  for (const u of units) {
    if (u.loose + u.kit <= 0) continue;
    const k = lineKeyOf(u.itemUuid, u.quality);
    const places = byLine.get(k) ?? new Map<string, FreeUnits[]>();
    const list = places.get(u.locationUuid) ?? [];
    list.push(u);
    places.set(u.locationUuid, list);
    byLine.set(k, places);
  }
  const taken: SetStandings['taken'] = new Map();
  const take = (id: number, loose: number, kit: number) => {
    if (loose + kit <= 0) return;
    const t = taken.get(id) ?? { loose: 0, kit: 0 };
    taken.set(id, { loose: t.loose + loose, kit: t.kit + kit });
  };

  const standings: SetStanding[] = sets.map((set) => {
    const lines = set.pieces.map((p) => byLine.get(lineKeyOf(p.itemUuid, p.quality)) ?? new Map<string, FreeUnits[]>());
    const places: SetAtPlace[] = [];
    if (set.pieces.length >= 2) {
      const everywhere = [...new Set(lines.flatMap((l) => [...l.keys()]))].sort();
      for (const loc of everywhere) {
        const here = lines.map((l) => l.get(loc) ?? []);
        const loose = here.map((hs) => Math.floor(hs.reduce((n, h) => n + h.loose, 0)));
        const kit = here.map((hs) => Math.floor(hs.reduce((n, h) => n + h.kit, 0)));
        const have = loose.map((n, i) => n + kit[i]);
        const complete = Math.min(...have);
        const looseSets = Math.min(...loose);
        const anchor = here.find((hs) => hs.length > 0)![0].holdingId;
        places.push({ locationUuid: loc, complete, kit: complete - Math.min(looseSets, complete), have, anchorHoldingId: anchor });
        if (complete <= 0) continue;
        // each piece gives up `complete` units, loose ones first
        here.forEach((hs) => {
          let left = complete;
          for (const h of hs) {
            const l = Math.min(Math.floor(h.loose), left);
            left -= l;
            take(h.holdingId, l, 0);
          }
          for (const h of hs) {
            const k = Math.min(Math.floor(h.kit), left);
            left -= k;
            take(h.holdingId, 0, k);
          }
        });
      }
    }
    return { set, quality: setQuality(set), complete: places.reduce((n, p) => n + p.complete, 0), places };
  });
  return { standings, taken };
}

/** which set lists a line — the Stash mark, and the "one set per
 * line" check before a write */
export function setByLine(sets: readonly StashSet[]): Map<string, StashSet> {
  const by = new Map<string, StashSet>();
  for (const s of sets) for (const p of s.pieces) by.set(lineKeyOf(p.itemUuid, p.quality), s);
  return by;
}

/** units of each line that complete sets use, over all places */
export function inSetsByLine(
  units: readonly FreeUnits[],
  taken: SetStandings['taken'],
): Map<string, number> {
  const by = new Map<string, number>();
  for (const u of units) {
    const t = taken.get(u.holdingId);
    if (!t) continue;
    const k = lineKeyOf(u.itemUuid, u.quality);
    by.set(k, (by.get(k) ?? 0) + t.loose + t.kit);
  }
  return by;
}

/**
 * What a set craft leaves behind: a set of the crafted lines when
 * none of them sits in a set yet. Lines that already are a set (the
 * same suit crafted again) need nothing — the count follows the
 * units — and a line listed by some other set is never taken from it.
 */
export function adoptCraftedSet(
  sets: readonly StashSet[],
  pieces: readonly StashSetPiece[],
  name: string,
): { name: string; pieces: StashSetPiece[] } | null {
  const distinct = [
    ...new Map(
      pieces.map((p) => [lineKeyOf(p.itemUuid, p.quality), { itemUuid: p.itemUuid, quality: p.quality }]),
    ).values(),
  ];
  if (distinct.length < 2) return null;
  const listed = setByLine(sets);
  if (distinct.some((p) => listed.has(lineKeyOf(p.itemUuid, p.quality)))) return null;
  return { name: uniqueSetName(sets, name), pieces: distinct };
}

/** "Morozov suit", then "Morozov suit (2)" — names are labels, but two
 * alike are a nuisance in a rule picker */
export function uniqueSetName(sets: readonly StashSet[], name: string): string {
  const base = name.trim() || 'Set';
  const names = new Set(sets.map((s) => s.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; ; i += 1) {
    const candidate = `${base} (${i})`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
}

/** a name for a group of items: the words their names share, in
 * order ("Morozov-SH Helmet Brushed" + "Morozov-SH Core Brushed" →
 * "Morozov-SH Brushed"); the first name when they share nothing */
export function suggestSetName(names: readonly string[]): string {
  if (names.length === 0) return 'Set';
  const words = names.map((n) => n.split(/\s+/).filter(Boolean));
  const shared = words[0].filter((w) => words.every((ws) => ws.includes(w)));
  return shared.length > 0 ? shared.join(' ') : names[0];
}

/** a row a dialog can take units from: a holding at ONE place */
export interface TakeRow {
  id: number;
  itemUuid: string | null;
  quality: number | null;
  available: number;
  /** what the dialog is about to take off it */
  take: number;
}

export interface SetTakeImpact {
  set: StashSet;
  /** the rows of the set's pieces, in piece order */
  rowIds: number[];
  /** complete sets among the rows before the take */
  before: number;
  /** whole sets the take carries (every piece taken that many times) */
  whole: number;
  /** complete sets the take leaves incomplete — pieces taken alone */
  broken: number;
}

/**
 * What a take does to the sets at one place (the sell and transfer
 * dialogs): how many whole sets it carries, and how many it breaks by
 * taking a piece alone. Only sets complete among the rows are named —
 * a set that is not complete here cannot be broken here.
 */
export function setTakeImpact(sets: readonly StashSet[], rows: readonly TakeRow[]): SetTakeImpact[] {
  const byLine = new Map<string, TakeRow>();
  for (const r of rows) if (r.itemUuid !== null) byLine.set(lineKeyOf(r.itemUuid, r.quality), r);
  const out: SetTakeImpact[] = [];
  for (const set of sets) {
    if (set.pieces.length < 2) continue;
    const mine = set.pieces.map((p) => byLine.get(lineKeyOf(p.itemUuid, p.quality)));
    if (mine.some((r) => r === undefined)) continue;
    const here = mine as TakeRow[];
    const before = Math.min(...here.map((r) => Math.floor(r.available)));
    if (before <= 0) continue;
    const whole = Math.min(before, ...here.map((r) => Math.floor(r.take)));
    const after = Math.max(0, Math.min(...here.map((r) => Math.floor(r.available - r.take))));
    out.push({ set, rowIds: here.map((r) => r.id), before, whole, broken: Math.max(0, before - after - whole) });
  }
  return out;
}
