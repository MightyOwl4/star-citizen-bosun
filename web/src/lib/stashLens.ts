/**
 * Stash lenses (050, pure): the inputs a lens of kind `items` runs on.
 * The engine (lensExposure) is shelf-agnostic; this is the Stash shelf
 * — which holdings it sees, what of them is free, and how its
 * categories are spelled.
 *
 * Free = not in use. A unit mounted on a ship port (027) or worn (035)
 * is never exposed; a stowed kit is a list, never a claim (046), so
 * gear a kit merely lists stays free. The personal wishlist claims
 * materials, not finished gear, and takes nothing here.
 */
import type { ExposureLine, FreeStockRow } from '@/lib/lensExposure';
import { round3 } from '@/lib/quantity';
import type { StashRow } from '@/lib/stash';
import { standSets, type FreeUnits, type SetStanding, type StashSet } from '@/lib/stashSets';
import { uniqueItemByCommodity } from '@/lib/wishlistAllocation';
import type { BlueprintRow, ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const UNKNOWN = '—';

/** the Stash's own type and subtype of an item — the page's facets and
 * the lens categories read this one function, so they cannot drift */
export function stashTypeOf(
  item: Pick<ItemRow, 'type_label' | 'sub_type_label'> | undefined,
  bp: Pick<BlueprintRow, 'fab_type' | 'fab_subtype'> | null | undefined,
): { type: string; subtype: string } {
  return {
    type: item?.type_label ?? bp?.fab_type ?? UNKNOWN,
    subtype: item?.sub_type_label ?? bp?.fab_subtype ?? UNKNOWN,
  };
}

/** every item category key starts with this — a materials family
 * ('mineral' | 'hand') never does */
export const ITEM_CATEGORY_PREFIX = 'item:';

/** `item:<type>` or `item:<type>/<subtype>`; the engine lets a type
 * rule match every subtype under it */
export function itemCategoryKey(type: string, subtype?: string | null): string {
  return subtype ? `${ITEM_CATEGORY_PREFIX}${type}/${subtype}` : `${ITEM_CATEGORY_PREFIX}${type}`;
}

/** the one category that is not a catalog type: free pieces a stored
 * (stowed) kit lists. It rides the stock ROW as its tag — kit
 * membership belongs to a unit, not to an item — and fits the same
 * `item:` key space, so the rule grammar and its storage are unchanged */
export const KIT_CATEGORY = `${ITEM_CATEGORY_PREFIX}@kits`;
export const KIT_CATEGORY_LABEL = 'Stored kits';

/** 051: every Stash set. A set is a subject of its own (its id), and
 * this is the category all of them sit in */
export const SET_CATEGORY = `${ITEM_CATEGORY_PREFIX}@sets`;
export const SET_CATEGORY_LABEL = 'All sets';
/** the Stash type a set row reads as — never offered as a type rule */
export const SET_TYPE = 'Set';

/** "Armor › Helmet" for a key, as the editor and the trace name it */
export function itemCategoryLabel(key: string): string {
  if (key === KIT_CATEGORY) return KIT_CATEGORY_LABEL;
  if (key === SET_CATEGORY) return SET_CATEGORY_LABEL;
  const body = key.startsWith(ITEM_CATEGORY_PREFIX) ? key.slice(ITEM_CATEGORY_PREFIX.length) : key;
  const cut = body.indexOf('/');
  return cut === -1 ? `all ${body}` : `${body.slice(0, cut)} › ${body.slice(cut + 1)}`;
}

/** item uuid → its full category key, against the current catalog
 * (a category rule follows the catalog, 039 rule 5) */
export function itemCategoryMap(items: readonly ItemRow[], blueprints: readonly BlueprintRow[]): Map<string, string> {
  const bpByOutput = new Map(blueprints.map((b) => [b.output_item_uuid, b]));
  const map = new Map<string, string>();
  for (const i of items) {
    const t = stashTypeOf(i, bpByOutput.get(i.uuid));
    if (t.type === UNKNOWN) continue;
    map.set(i.uuid, itemCategoryKey(t.type, t.subtype === UNKNOWN ? null : t.subtype));
  }
  return map;
}

export interface ItemCategoryOption {
  key: string;
  label: string;
}

/** the categories worth offering: the types and subtypes of what the
 * player actually holds, types first */
export function itemCategoryOptions(
  rows: ReadonlyArray<Pick<StashRow, 'type' | 'subtype'>>,
  /** offer "Stored kits" too — only where kits are known: one's own
   * Stash, never an org's pooled gear */
  withKits = false,
  /** offer "All sets" (051) — wherever set lines can appear */
  withSets = false,
): ItemCategoryOption[] {
  return [
    ...(withSets ? [{ key: SET_CATEGORY, label: SET_CATEGORY_LABEL }] : []),
    ...(withKits ? [{ key: KIT_CATEGORY, label: KIT_CATEGORY_LABEL }] : []),
    ...typeCategoryOptions(rows),
  ];
}

function typeCategoryOptions(rows: ReadonlyArray<Pick<StashRow, 'type' | 'subtype'>>): ItemCategoryOption[] {
  const keys = new Set<string>();
  for (const r of rows) {
    if (r.type === UNKNOWN || r.type === SET_TYPE) continue;
    keys.add(itemCategoryKey(r.type));
    if (r.subtype !== UNKNOWN) keys.add(itemCategoryKey(r.type, r.subtype));
  }
  return [...keys].sort((a, b) => a.localeCompare(b)).map((key) => ({ key, label: itemCategoryLabel(key) }));
}

/**
 * Units per holding that STORED kits list. A line's own link counts;
 * an "away" line (its unit was consumed — the holding row went, so the
 * link dropped) counts against the identical piece sitting at the
 * kit's location, if one has arrived since: that is the unit equipping
 * the kit would draw (equipPlan's fallback), so a lens must see it as
 * the kit's. Identical pieces at one place are ONE holding, so a
 * deduction always spends the spare before the link can drop. Loose
 * lines track nothing.
 */
export function kittedByHolding(
  kits: ReadonlyArray<{ id: string; location_uuid: string | null }>,
  slots: ReadonlyArray<{
    kit_id: string; item_uuid: string; holding_id: number | null; quality: number | null; from_stash: boolean;
  }>,
  holdings: readonly HoldingRow[],
): Map<number, number> {
  const placeOf = new Map(kits.filter((k) => k.location_uuid !== null).map((k) => [k.id, k.location_uuid!]));
  const by = new Map<number, number>();
  for (const s of slots) {
    const place = placeOf.get(s.kit_id);
    if (place === undefined || !s.from_stash) continue;
    const id =
      s.holding_id ??
      holdings.find(
        (h) => h.item_uuid === s.item_uuid && h.location_uuid === place && (h.quality ?? null) === (s.quality ?? null),
      )?.id;
    if (id !== undefined) by.set(id, (by.get(id) ?? 0) + 1);
  }
  return by;
}

/**
 * Item holdings → the free stock a stash lens decides about. Gem twins
 * stay out (they live on Materials through the commodity bridge);
 * `mounted` is links per holding over fleet ports AND worn rows — a
 * merged holding of n backs up to n links, the rest is free.
 * `kitted` is links per holding over STORED kits: those pieces stay
 * free (a kit is a list, never a claim — 046) but ride a row of their
 * own tagged KIT_CATEGORY, so a rule can name them. With some units in
 * use, the kit's pieces are assumed to be among the free ones.
 */
export function stashLensStock(
  holdings: readonly HoldingRow[],
  mounted: ReadonlyMap<number, number>,
  items: readonly ItemRow[],
  kitted: ReadonlyMap<number, number> = new Map(),
  sets: readonly StashSet[] = [],
): FreeStockRow[] {
  const units = stashFreeUnits(holdings, mounted, items, kitted);
  return stockOfUnits(units, standSets(sets, units));
}

/** the free units behind the stock: per holding, loose and kit-listed */
export function stashFreeUnits(
  holdings: readonly HoldingRow[],
  mounted: ReadonlyMap<number, number>,
  items: readonly ItemRow[],
  kitted: ReadonlyMap<number, number> = new Map(),
): FreeUnits[] {
  const gems = new Set(uniqueItemByCommodity([...items]).values());
  const out: FreeUnits[] = [];
  for (const h of holdings) {
    if (h.item_uuid === null || gems.has(h.item_uuid)) continue;
    const free = round3(Number(h.quantity) - (mounted.get(h.id) ?? 0));
    if (free <= 0) continue;
    const kit = Math.min(free, kitted.get(h.id) ?? 0);
    out.push({
      holdingId: h.id, itemUuid: h.item_uuid, quality: h.quality, locationUuid: h.location_uuid ?? '',
      loose: round3(free - kit), kit,
    });
  }
  return out;
}

/**
 * Free units → stock rows (051). The units that make complete sets
 * leave their piece rows and stand as ONE row of the set per place,
 * counted in sets: the subject is the set's id, the quality the one
 * its pieces share, the holding the first piece's (a real place, for
 * a listing's place split). A set that needs a kit-listed piece is
 * tagged like one. What is left on a piece row is its spares.
 */
export function stockOfUnits(
  units: readonly FreeUnits[],
  stood: { standings: readonly SetStanding[]; taken: ReadonlyMap<number, { loose: number; kit: number }> },
): FreeStockRow[] {
  const out: FreeStockRow[] = [];
  for (const u of units) {
    const t = stood.taken.get(u.holdingId) ?? { loose: 0, kit: 0 };
    const row = { holdingId: u.holdingId, subjectUuid: u.itemUuid, quality: u.quality, unit: 'count' as const };
    const loose = round3(u.loose - t.loose);
    const kit = round3(u.kit - t.kit);
    if (loose > 0) out.push({ ...row, quantity: loose });
    if (kit > 0) out.push({ ...row, quantity: kit, tag: KIT_CATEGORY });
  }
  for (const s of stood.standings) {
    for (const p of s.places) {
      if (p.complete <= 0) continue;
      const row = { holdingId: p.anchorHoldingId, subjectUuid: s.set.id, quality: s.quality, unit: 'count' as const };
      if (p.complete - p.kit > 0) out.push({ ...row, quantity: p.complete - p.kit });
      if (p.kit > 0) out.push({ ...row, quantity: p.kit, tag: KIT_CATEGORY });
    }
  }
  return out;
}

/** a set as a Stash row (051): the line every reader of Stash rows —
 * the lens preview, a share payload, the org drain — joins to. Its
 * pieces carry the crafted stats of their own rows. */
export function setStashRow(standing: SetStanding, rows: readonly StashRow[]): StashRow {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const { set } = standing;
  return {
    key: `${set.id}|${standing.quality ?? ''}`,
    itemUuid: set.id,
    bpUuid: null,
    name: set.name,
    quality: standing.quality,
    type: SET_TYPE,
    subtype: UNKNOWN,
    classifier: UNKNOWN,
    grade: UNKNOWN,
    size: UNKNOWN,
    ingredients: [],
    primeStat: null,
    count: standing.complete,
    entries: standing.places
      .filter((p) => p.complete > 0)
      .map((p) => ({ holdingId: p.anchorHoldingId, locationUuid: p.locationUuid, quantity: p.complete })),
    patches: [],
    set: {
      name: set.name,
      pieces: set.pieces.map((p) => {
        const row = byKey.get(`${p.itemUuid}|${p.quality ?? ''}`);
        return {
          itemUuid: p.itemUuid,
          quality: p.quality,
          name: row?.name ?? '',
          stats: row ? sharedStatsOf(row) : null,
        };
      }),
    },
  };
}

const lineKey = (subject: string, quality: number | null) => `${subject}|${quality ?? ''}`;

export interface StashLensLine {
  row: StashRow;
  /** free pieces of the row — what the lens gets to decide about */
  held: number;
  /** of those, what the lens exposes */
  exposed: number;
  /** pieces in use (mounted or worn): never the lens's business */
  inUse: number;
  /** of the free pieces, how many a stored kit lists */
  inKits: number;
  /** pieces that stand in complete sets (051): the lens decides about
   * them on the set's line, not here */
  inSets: number;
}

/** the Stash rows lit by a lens: per item × quality, held free vs
 * exposed. Rows with nothing free (all in use) are kept with held 0 so
 * the preview can say why they are missing from the count. */
export function stashLensLines(
  rows: readonly StashRow[],
  stock: readonly FreeStockRow[],
  exposed: readonly ExposureLine[],
  /** units per line that complete sets use (051) */
  inSets: ReadonlyMap<string, number> = new Map(),
): StashLensLine[] {
  const free = new Map<string, number>();
  const kits = new Map<string, number>();
  for (const s of stock) {
    const k = lineKey(s.subjectUuid, s.quality);
    free.set(k, round3((free.get(k) ?? 0) + s.quantity));
    if (s.tag === KIT_CATEGORY) kits.set(k, round3((kits.get(k) ?? 0) + s.quantity));
  }
  const out = new Map<string, number>();
  for (const e of exposed) {
    const k = lineKey(e.subjectUuid, e.quality);
    out.set(k, round3((out.get(k) ?? 0) + e.quantity));
  }
  return rows.map((row) => {
    const k = lineKey(row.itemUuid, row.quality);
    const held = free.get(k) ?? 0;
    const sets = inSets.get(k) ?? 0;
    return {
      row, held, exposed: out.get(k) ?? 0, inUse: round3(row.count - held - sets), inKits: kits.get(k) ?? 0,
      inSets: sets,
    };
  });
}

/** the crafted stats others may see (050 decision 4): the resulting
 * numbers as text, never the slot qualities behind them */
export interface SharedItemStats {
  prime: { name: string; pct: string } | null;
  lines: Array<{ name: string; pct: string }>;
  /** 051: the line is a SET — its name and pieces, so a reader with
   * no access to the owner's sets can still render it */
  set?: SharedSetInfo;
}

export interface SharedSetInfo {
  name: string;
  pieces: Array<{ item_uuid: string; quality: number | null; stats?: SharedItemStats | null }>;
}

export function sharedStatsOf(row: Pick<StashRow, 'primeStat' | 'ingredients' | 'set'>): SharedItemStats | null {
  if (row.set) {
    return {
      prime: null,
      lines: [],
      set: {
        name: row.set.name,
        pieces: row.set.pieces.map((p) => ({
          item_uuid: p.itemUuid,
          quality: p.quality,
          ...(p.stats ? { stats: p.stats } : {}),
        })),
      },
    };
  }
  const lines = row.ingredients
    .filter((i) => i.propName !== null && i.valuePct !== null)
    .map((i) => ({ name: i.propName!, pct: i.valuePct! }));
  if (row.primeStat === null && lines.length === 0) return null;
  return { prime: row.primeStat, lines };
}

/** Stats as they come back from the database, checked. The column is
 * jsonb that ANOTHER member's client wrote (org pool rows) or that the
 * link's owner wrote (a share payload); the database bounds its size,
 * not its shape. Everything that reads stats reads them through here:
 * a shape this app could not have written is dropped to "no stats",
 * so one malformed row costs its own line a few words and never the
 * page (audit 2026-12-18, F-18). Unknown keys do not survive. */
export function parseSharedStats(value: unknown, depth = 0): SharedItemStats | null {
  if (!isRecord(value)) return null;
  const prime = value.prime ?? null;
  if (prime !== null && !isStatLine(prime)) return null;
  const lines = value.lines ?? [];
  if (!Array.isArray(lines) || !lines.every(isStatLine)) return null;
  const out: SharedItemStats = {
    prime: prime === null ? null : { name: prime.name, pct: prime.pct },
    lines: lines.map((l) => ({ name: l.name, pct: l.pct })),
  };
  if (value.set == null) return out;
  // a set's pieces carry stats of their own, and a piece is never a set
  const set = value.set;
  if (depth > 0 || !isRecord(set) || typeof set.name !== 'string' || !Array.isArray(set.pieces)) return null;
  const pieces: SharedSetInfo['pieces'] = [];
  for (const p of set.pieces as unknown[]) {
    if (!isRecord(p) || typeof p.item_uuid !== 'string') return null;
    if (p.quality != null && typeof p.quality !== 'number') return null;
    const stats = p.stats == null ? null : parseSharedStats(p.stats, depth + 1);
    pieces.push({ item_uuid: p.item_uuid, quality: p.quality ?? null, ...(stats ? { stats } : {}) });
  }
  out.set = { name: set.name, pieces };
  return out;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isStatLine(v: unknown): v is { name: string; pct: string } {
  return isRecord(v) && typeof v.name === 'string' && typeof v.pct === 'string';
}

/** "+18.8% Damage · +5.66% Fire rate" — one line of chat text */
export function statsText(stats: SharedItemStats | null): string {
  if (!stats) return '';
  if (stats.set) return `set of ${stats.set.pieces.length}`;
  if (stats.prime) return `${stats.prime.pct} ${stats.prime.name}`;
  return stats.lines.map((l) => `${l.pct} ${l.name}`).join(' · ');
}

/** stats equality, field by field — the stored side round-trips
 * through jsonb (keys reorder), so serialized forms are never compared.
 * Absent and null are the same "no stats". */
export function sameSharedStats(
  a: SharedItemStats | null | undefined,
  b: SharedItemStats | null | undefined,
): boolean {
  if (a == null || b == null) return (a ?? null) === (b ?? null);
  const pa = a.prime ?? null;
  const pb = b.prime ?? null;
  if ((pa === null) !== (pb === null)) return false;
  if (pa && pb && (pa.name !== pb.name || pa.pct !== pb.pct)) return false;
  const la = a.lines ?? [];
  const lb = b.lines ?? [];
  if (la.length !== lb.length || !la.every((x, i) => x.name === lb[i].name && x.pct === lb[i].pct)) return false;
  const sa = a.set ?? null;
  const sb = b.set ?? null;
  if (sa === null || sb === null) return sa === sb;
  return (
    sa.name === sb.name &&
    sa.pieces.length === sb.pieces.length &&
    sa.pieces.every((p, i) => {
      const o = sb.pieces[i];
      return p.item_uuid === o.item_uuid && (p.quality ?? null) === (o.quality ?? null) && sameSharedStats(p.stats, o.stats);
    })
  );
}
