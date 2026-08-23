/**
 * Fleet import (feature 025): read a StarJump FleetViewer export
 * (hangar.link → Export, `type: starjumpFleetviewer`; the older
 * fleetviewer.link wrote the same file) in the browser and resolve its ships to
 * flyable catalog hulls. Import-what-matches, report the rest — the
 * catalog is game-file derived, so concept hulls are simply not there
 * (user call 2026-08-23: flight-ready only).
 */
import type { VehicleRow } from '@/types/crafting';

export interface ImportedShip {
  shipSlug: string;
  variantSlug: string;
  /** the canvas label — a title candidate when it is not just the model name */
  label: string;
}

export type UnmatchedReason = 'not flyable yet' | 'unknown' | 'ambiguous';

/** lowercase, letters and digits only: "Zeus Mk II ES" / "zeus-mkii-es" → "zeusmkiies" */
export function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const VARIANT_SLUG = /-(collector|btala)\b/;
const VARIANT_NAME = /\b(wikelo|pyam exec|alliance)\b/i;

/**
 * A hull you can actually own and fly: flight-ready, and not one of
 * the collector / Wikelo / PYAM / Alliance reward variants — those
 * are functionally the base hull (memory `wikelo-variant-ships`).
 */
export function isFlyableHull(v: Pick<VehicleRow, 'name' | 'slug' | 'production_status'>): boolean {
  if (v.production_status !== 'flight-ready') return false;
  if (v.slug && VARIANT_SLUG.test(v.slug)) return false;
  return !VARIANT_NAME.test(v.name);
}

/**
 * One hull per display name: the game files carry event editions and
 * AI variants under the same name (aegs-idris-p, -fw-25, -tsg; Carrack,
 * Polaris, Cutlass Black …). The base hull is the shortest slug.
 */
export function baseHulls(vehicles: readonly VehicleRow[]): VehicleRow[] {
  const byName = new Map<string, VehicleRow>();
  for (const v of vehicles) {
    if (!isFlyableHull(v)) continue;
    const prev = byName.get(v.name);
    if (!prev || (v.slug?.length ?? 99) < (prev.slug?.length ?? 99)) byName.set(v.name, v);
  }
  return [...byName.values()];
}

export function parseStarJump(text: string): { ships: ImportedShip[] } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: 'not a JSON file' };
  }
  if (typeof json !== 'object' || json === null) return { error: 'not a StarJump export' };
  const j = json as { type?: unknown; canvasItems?: unknown };
  if (j.type !== 'starjumpFleetviewer') return { error: 'not a StarJump FleetViewer export' };
  if (!Array.isArray(j.canvasItems)) return { error: 'export carries no canvas items' };
  const ships: ImportedShip[] = [];
  for (const raw of j.canvasItems) {
    if (typeof raw !== 'object' || raw === null) continue;
    const it = raw as Record<string, unknown>;
    if (it.itemType !== 'SHIP' || typeof it.shipSlug !== 'string' || !it.shipSlug) continue;
    ships.push({
      shipSlug: it.shipSlug,
      variantSlug: typeof it.variantSlug === 'string' ? it.variantSlug : '',
      label: typeof it.defaultText === 'string' ? it.defaultText.trim() : '',
    });
  }
  return { ships };
}

/** wiki slugs are `mfr-model`; the model part is what StarJump uses */
function slugTail(slug: string | null): string | null {
  if (!slug) return null;
  const i = slug.indexOf('-');
  return i > 0 ? slug.slice(i + 1) : slug;
}

interface HullKey {
  vehicle: VehicleRow;
  key: string;
}

function hullKeys(vehicles: VehicleRow[]): HullKey[] {
  const keys: HullKey[] = [];
  for (const v of vehicles) {
    keys.push({ vehicle: v, key: normalizeKey(v.name) });
    const tail = slugTail(v.slug);
    if (tail) keys.push({ vehicle: v, key: normalizeKey(tail) });
  }
  return keys;
}

/** exact beats prefix beats suffix; within a rank the shortest key wins */
function rankMatches(candidate: string, keys: HullKey[]): HullKey[] {
  if (candidate.length < 3) return [];
  for (const test of [
    (k: string) => k === candidate,
    (k: string) => k.startsWith(candidate),
    (k: string) => k.endsWith(candidate),
  ]) {
    const hits = keys.filter((h) => test(h.key));
    if (hits.length === 0) continue;
    const shortest = Math.min(...hits.map((h) => h.key.length));
    return hits.filter((h) => h.key.length === shortest);
  }
  return [];
}

export type Resolution = { vehicle: VehicleRow } | { reason: UnmatchedReason };

/**
 * variantSlug first (the more specific hull), then shipSlug, then the
 * label. Anything that only matches a non-flyable catalog row is "not
 * flyable yet"; two different hulls at the same rank and length is
 * "ambiguous" — reported, never guessed.
 */
export function resolveHull(ship: ImportedShip, vehicles: VehicleRow[]): Resolution {
  const flyable = hullKeys(baseHulls(vehicles));
  const all = hullKeys(vehicles);
  let sawNonFlyable = false;
  for (const raw of [ship.variantSlug, ship.shipSlug, ship.label]) {
    const candidate = normalizeKey(raw);
    if (!candidate) continue;
    const hits = rankMatches(candidate, flyable);
    const uuids = new Set(hits.map((h) => h.vehicle.uuid));
    if (uuids.size === 1) return { vehicle: hits[0].vehicle };
    if (uuids.size > 1) return { reason: 'ambiguous' };
    if (rankMatches(candidate, all).length > 0) sawNonFlyable = true;
  }
  return { reason: sawNonFlyable ? 'not flyable yet' : 'unknown' };
}

/** "C8R Pisces" on "C8R Pisces Rescue" is the model name, not a title */
export function labelSaysMore(label: string, modelName: string): boolean {
  const l = normalizeKey(label);
  const m = normalizeKey(modelName);
  if (!l) return false;
  return !m.includes(l) && !l.includes(m);
}

export interface ImportPlan {
  /** hulls to create, with how many and the title they carry */
  add: Array<{ vehicle: VehicleRow; title: string; count: number }>;
  /** hulls the fleet already holds enough of */
  present: Array<{ vehicle: VehicleRow; count: number }>;
  unmatched: Array<{ ship: ImportedShip; reason: UnmatchedReason }>;
}

/**
 * Count-based merge per hull: two Prospectors in the file and one in
 * the fleet adds one. Re-imports only ever add the surplus. The label
 * becomes the title only when it says more than the model name.
 */
export function planFleetImport(
  ships: ImportedShip[],
  vehicles: VehicleRow[],
  fleet: Array<{ vehicle_uuid: string }>,
): ImportPlan {
  const inFleet = new Map<string, number>();
  for (const s of fleet) inFleet.set(s.vehicle_uuid, (inFleet.get(s.vehicle_uuid) ?? 0) + 1);
  const wanted = new Map<string, { vehicle: VehicleRow; titles: string[] }>();
  const unmatched: ImportPlan['unmatched'] = [];
  for (const ship of ships) {
    const r = resolveHull(ship, vehicles);
    if ('reason' in r) {
      unmatched.push({ ship, reason: r.reason });
      continue;
    }
    const slot = wanted.get(r.vehicle.uuid) ?? { vehicle: r.vehicle, titles: [] };
    const title = labelSaysMore(ship.label, r.vehicle.name) ? ship.label : '';
    slot.titles.push(title);
    wanted.set(r.vehicle.uuid, slot);
  }
  const add: ImportPlan['add'] = [];
  const present: ImportPlan['present'] = [];
  for (const [uuid, { vehicle, titles }] of wanted) {
    const have = inFleet.get(uuid) ?? 0;
    const surplus = titles.length - have;
    if (have > 0) present.push({ vehicle, count: Math.min(have, titles.length) });
    if (surplus <= 0) continue;
    // the last `surplus` labels are the ones not yet represented
    for (const title of titles.slice(titles.length - surplus)) {
      const prev = add.find((a) => a.vehicle.uuid === uuid && a.title === title);
      if (prev) prev.count += 1;
      else add.push({ vehicle, title, count: 1 });
    }
  }
  const byName = (a: { vehicle: VehicleRow }, b: { vehicle: VehicleRow }) =>
    a.vehicle.name.localeCompare(b.vehicle.name);
  return { add: add.sort(byName), present: present.sort(byName), unmatched };
}

/**
 * Profession (027): the wiki's eleven careers folded into six the
 * fleet filter can show. The odd one-off careers (Gunship, Snub
 * Fighter, Starter) land where their ships belong.
 */
export type Profession = 'combat' | 'transport' | 'industrial' | 'exploration' | 'support' | 'competition';
export const PROFESSIONS: readonly Profession[] = ['combat', 'transport', 'industrial', 'exploration', 'support', 'competition'];

export function professionOf(career: string | null): Profession | null {
  switch ((career ?? '').toLowerCase()) {
    case 'combat':
    case 'gunship':
    case 'snub fighter':
      return 'combat';
    case 'transporter':
    case 'starter':
      return 'transport';
    case 'industrial':
    case 'ground':
      return 'industrial';
    case 'exploration':
    case 'multi-role':
      return 'exploration';
    case 'support':
      return 'support';
    case 'competition':
      return 'competition';
    default:
      return null;
  }
}
