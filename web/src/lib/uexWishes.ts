/**
 * Wishes made for UEX (071, pure). A wish with the UEX switch on says
 * "this is crafted to be sold": what its reserved materials can make
 * counts as available on the fed listing, and a minimum of finished
 * items in the Stash can be asked for — under it, the site reminds to
 * craft.
 *
 * Craftable is read off the wishlist's OWN allocation (owner,
 * 2026-12-25): whole items fully covered by what the wish reserves,
 * never more than it still asks for. It follows the priorities, so two
 * wishes never count one pile twice.
 *
 * Quality stays exact, as everywhere: craftable items are added only to
 * the line of the quality the craft comes out at. A set (048) is one
 * thing: its craftable count is complete sets, added to the Stash set
 * (051) that lists its pieces at those qualities.
 */
import { round3 } from '@/lib/quantity';
import { lineKeyOf, setByLine, setQuality, type SetStanding } from '@/lib/stashSets';
import { wantedLineKey } from '@/lib/uex';
import type { AllocEntry, AllocSlot, EntryAllocation } from '@/lib/wishlistAllocation';
import { slotAverage } from '@/lib/wishlistAllocation';

export interface UexWish {
  entryId: number;
  /** the blueprint's output item */
  itemUuid: string;
  itemName: string;
  /** the LIVE set the wish is a piece of (two or more open pieces) */
  setGroup: string | null;
  /** the set's display name (the preset the suit was wished under) */
  setName: string;
  uex: boolean;
  minStock: number | null;
  /** the blueprint is marked Owned — nothing is craftable without it */
  owned: boolean;
  /** what the preset can produce: the product quality at every slot's
   * minimum and at every slot's maximum (equal for a precise preset) */
  window: { min: number; max: number };
  /** the open wish and its allocation; null once fulfilled */
  open: { entry: AllocEntry; alloc: EntryAllocation } | null;
}

/** the product quality a preset's slots can produce, floor and top */
export function qualityWindow(slots: readonly AllocSlot[]): { min: number; max: number } {
  if (slots.length === 0) return { min: 0, max: 0 };
  const mean = (pick: (s: AllocSlot) => number) =>
    Math.round(slots.reduce((acc, s) => acc + pick(s), 0) / slots.length);
  return { min: mean((s) => s.min), max: mean((s) => s.max) };
}

/**
 * Whole items the wish's reservation covers, and the quality they come
 * out at: per slot the best-first blend of what those items take (the
 * fabricator's batch model), the product the plain mean of the slots.
 * `cap` asks for fewer (a set crafts as many as its scarcest piece).
 */
export function craftableOf(
  entry: AllocEntry,
  alloc: EntryAllocation,
  cap = Infinity,
): { units: number; quality: number | null } {
  if (entry.slots.length === 0) return { units: 0, quality: null };
  let units = Math.min(entry.count, cap);
  for (const def of entry.slots) {
    const s = alloc.slots.find((x) => x.ordinal === def.ordinal);
    if (!s || def.qtyPerUnit <= 0) return { units: 0, quality: null };
    units = Math.min(units, Math.floor(round3(s.reservedTotal) / def.qtyPerUnit + 1e-9));
  }
  if (units <= 0) return { units: 0, quality: null };
  const slotQualities = entry.slots.map((def) => {
    const s = alloc.slots.find((x) => x.ordinal === def.ordinal)!;
    let need = round3(def.qtyPerUnit * units);
    const total = need;
    let sum = 0;
    for (const r of s.reserved) {
      if (need <= 0) break;
      const take = Math.min(r.qty, need);
      sum += take * r.quality;
      need = round3(need - take);
    }
    return slotAverage(sum / total);
  });
  return {
    units,
    quality: Math.round(slotQualities.reduce((a, q) => a + q, 0) / slotQualities.length),
  };
}

/** what a card (or a set header) says about its UEX side */
export interface UexWishStatus {
  /** items (or complete sets) the reservation can make now */
  craftable: number;
  /** the quality they come out at; null when nothing is craftable, or
   * a set whose pieces come out at different qualities */
  quality: number | null;
  /** finished items (complete sets) in the Stash that count */
  stock: number;
  minStock: number | null;
  /** how many to craft NOW toward the minimum: what it lacks, capped
   * by what can be crafted — a reminder nobody can act on is noise.
   * 0 = fine, no minimum, or nothing craftable */
  short: number;
  /** sets only: the Stash set the craftable sets are added to, null
   * when no Stash set lists the pieces at the craft's qualities */
  stashSet?: string | null;
}

export interface UexShortfall {
  /** stable key: `e<entry id>` or `s<set group>` */
  key: string;
  name: string;
  set: boolean;
  need: number;
}

/** a line the craftable count stands on — the matcher's candidate */
export interface UexCraftLine {
  subjectUuid: string;
  quality: number | null;
  unit: 'count';
  units: number;
  /** the subject is a Stash set (051) */
  set?: boolean;
}

export interface UexWishReport {
  /** wantedLineKey → units to add to the feed of that line */
  extra: Map<string, number>;
  lines: UexCraftLine[];
  /** by entry id — a piece of a set carries its set's status */
  byEntry: Map<number, UexWishStatus>;
  bySet: Map<string, UexWishStatus>;
  shortfalls: UexShortfall[];
}

export interface StashView {
  /** free stock rows: spare pieces under their item, complete sets
   * under the set's id (stockOfUnits) */
  stock: ReadonlyArray<{ subjectUuid: string; quality: number | null; quantity: number }>;
  standings: readonly SetStanding[];
}

const inWindow = (q: number | null, w: { min: number; max: number }) => q !== null && q >= w.min && q <= w.max;

export function uexWishReport(wishes: readonly UexWish[], stash: StashView): UexWishReport {
  const extra = new Map<string, number>();
  const lines: UexCraftLine[] = [];
  const byEntry = new Map<number, UexWishStatus>();
  const bySet = new Map<string, UexWishStatus>();
  const shortfalls: UexShortfall[] = [];
  const addLine = (line: UexCraftLine) => {
    const key = wantedLineKey(line.subjectUuid, line.quality, 'count');
    extra.set(key, (extra.get(key) ?? 0) + line.units);
    const known = lines.find((l) => l.subjectUuid === line.subjectUuid && l.quality === line.quality);
    if (known) known.units += line.units;
    else lines.push({ ...line });
  };
  const shortOf = (min: number | null, stock: number, craftable: number) =>
    min !== null && min > stock ? Math.min(min - stock, craftable) : 0;

  // ---- single wishes ----------------------------------------------------
  for (const w of wishes) {
    if (w.setGroup !== null || !w.uex) continue;
    const made = w.open && w.owned ? craftableOf(w.open.entry, w.open.alloc) : { units: 0, quality: null };
    const stock = Math.floor(
      stash.stock
        .filter((r) => r.subjectUuid === w.itemUuid && inWindow(r.quality, w.window))
        .reduce((n, r) => n + r.quantity, 0),
    );
    const short = shortOf(w.minStock, stock, made.units);
    byEntry.set(w.entryId, { craftable: made.units, quality: made.quality, stock, minStock: w.minStock, short });
    if (made.units > 0) addLine({ subjectUuid: w.itemUuid, quality: made.quality, unit: 'count', units: made.units });
    if (short > 0) shortfalls.push({ key: `e${w.entryId}`, name: w.itemName, set: false, need: short });
  }

  // ---- sets: one switch, one minimum, counted in complete sets ----------
  const groups = new Map<string, UexWish[]>();
  for (const w of wishes) {
    if (w.setGroup === null) continue;
    groups.set(w.setGroup, [...(groups.get(w.setGroup) ?? []), w]);
  }
  const listed = setByLine(stash.standings.map((s) => s.set));
  for (const [group, pieces] of groups) {
    if (!pieces.some((p) => p.uex)) continue;
    const open = pieces.filter((p) => p.open !== null);
    const minStock = pieces.find((p) => p.minStock !== null)?.minStock ?? null;
    // as many sets as the scarcest open piece allows
    const sets =
      open.length === 0 || open.some((p) => !p.owned)
        ? 0
        : Math.min(...open.map((p) => craftableOf(p.open!.entry, p.open!.alloc).units));
    const made = open.map((p) => ({ piece: p, ...craftableOf(p.open!.entry, p.open!.alloc, sets) }));
    // the Stash set that lists every open piece at the craft's quality
    const first = sets > 0 ? listed.get(lineKeyOf(made[0].piece.itemUuid, made[0].quality)) : undefined;
    const target =
      first && made.every((m) => listed.get(lineKeyOf(m.piece.itemUuid, m.quality)) === first) ? first : null;
    // finished sets: every Stash set whose pieces answer the open ones
    const stock = stash.standings
      .filter(
        (s) =>
          open.length > 0 &&
          open.every((p) => s.set.pieces.some((sp) => sp.itemUuid === p.itemUuid && inWindow(sp.quality, p.window))),
      )
      .reduce((n, s) => n + s.complete, 0);
    const short = shortOf(minStock, stock, sets);
    const qualities = new Set(made.map((m) => m.quality));
    const status: UexWishStatus = {
      craftable: sets,
      quality: sets > 0 && qualities.size === 1 ? made[0].quality : null,
      stock,
      minStock,
      short,
      stashSet: target?.name ?? null,
    };
    bySet.set(group, status);
    for (const p of pieces) byEntry.set(p.entryId, status);
    if (sets > 0 && target) {
      addLine({ subjectUuid: target.id, quality: setQuality(target), unit: 'count', units: sets, set: true });
    }
    if (short > 0) {
      shortfalls.push({ key: `s${group}`, name: pieces[0].setName || 'a set', set: true, need: short });
    }
  }
  return { extra, lines, byEntry, bySet, shortfalls };
}

/** the notice's sentence: "2 × Argo Ore Pod, 1 × Defiance suit (set)" */
export function shortfallText(shortfalls: readonly UexShortfall[]): string {
  return shortfalls.map((s) => `${s.need} × ${s.name}${s.set ? ' (set)' : ''}`).join(', ');
}
