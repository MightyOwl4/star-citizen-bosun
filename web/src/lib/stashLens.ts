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

/** "Armor › Helmet" for a key, as the editor and the trace name it */
export function itemCategoryLabel(key: string): string {
  if (key === KIT_CATEGORY) return KIT_CATEGORY_LABEL;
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
): ItemCategoryOption[] {
  const types = typeCategoryOptions(rows);
  return withKits ? [{ key: KIT_CATEGORY, label: KIT_CATEGORY_LABEL }, ...types] : types;
}

function typeCategoryOptions(rows: ReadonlyArray<Pick<StashRow, 'type' | 'subtype'>>): ItemCategoryOption[] {
  const keys = new Set<string>();
  for (const r of rows) {
    if (r.type === UNKNOWN) continue;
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
): FreeStockRow[] {
  const gems = new Set(uniqueItemByCommodity([...items]).values());
  const out: FreeStockRow[] = [];
  for (const h of holdings) {
    if (h.item_uuid === null || gems.has(h.item_uuid)) continue;
    const free = round3(Number(h.quantity) - (mounted.get(h.id) ?? 0));
    if (free <= 0) continue;
    const inKit = Math.min(free, kitted.get(h.id) ?? 0);
    const row = { holdingId: h.id, subjectUuid: h.item_uuid, quality: h.quality, unit: 'count' as const };
    if (free - inKit > 0) out.push({ ...row, quantity: round3(free - inKit) });
    if (inKit > 0) out.push({ ...row, quantity: inKit, tag: KIT_CATEGORY });
  }
  return out;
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
}

/** the Stash rows lit by a lens: per item × quality, held free vs
 * exposed. Rows with nothing free (all in use) are kept with held 0 so
 * the preview can say why they are missing from the count. */
export function stashLensLines(
  rows: readonly StashRow[],
  stock: readonly FreeStockRow[],
  exposed: readonly ExposureLine[],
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
    return { row, held, exposed: out.get(k) ?? 0, inUse: round3(row.count - held), inKits: kits.get(k) ?? 0 };
  });
}

/** the crafted stats others may see (050 decision 4): the resulting
 * numbers as text, never the slot qualities behind them */
export interface SharedItemStats {
  prime: { name: string; pct: string } | null;
  lines: Array<{ name: string; pct: string }>;
}

export function sharedStatsOf(row: Pick<StashRow, 'primeStat' | 'ingredients'>): SharedItemStats | null {
  const lines = row.ingredients
    .filter((i) => i.propName !== null && i.valuePct !== null)
    .map((i) => ({ name: i.propName!, pct: i.valuePct! }));
  if (row.primeStat === null && lines.length === 0) return null;
  return { prime: row.primeStat, lines };
}

/** "+18.8% Damage · +5.66% Fire rate" — one line of chat text */
export function statsText(stats: SharedItemStats | null): string {
  if (!stats) return '';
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
  return la.length === lb.length && la.every((x, i) => x.name === lb[i].name && x.pct === lb[i].pct);
}
