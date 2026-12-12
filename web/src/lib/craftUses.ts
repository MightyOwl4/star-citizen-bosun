/**
 * Material uses (053, pure): the Crafting library read from the
 * material's side. A USE is one appearance of a subject in a recipe —
 * this material, in this slot, moving these properties, at this rank.
 * "What is Borase good for" is its uses grouped by property.
 *
 * One use per slot OPTION (a slot may accept alternatives). Rank is
 * 026's curated tier for the output's type — no second ranking — and a
 * slot moving several properties takes its best one.
 *
 * Filters judge the matched USE, never the recipe: a cooler whose
 * shell is Borase is not a Coolant Rating use of Borase because its
 * other slots move Coolant Rating.
 */
import { TIER_RANK, tierOf, type StatTier } from '@/lib/statPriority';
import type { BlueprintRow, ItemRow, SlotModifierRow, SlotOptionRow } from '@/types/crafting';

export interface UseProp {
  key: string;
  tier: StatTier;
}

export interface Use {
  bpUuid: string;
  slotOrdinal: number;
  /** canonical subject: a gem item counts as its commodity (the same
   * bridge the lens code uses), so held stock and recipes agree */
  subjectUuid: string;
  kind: 'resource' | 'item';
  quantity: number;
  minQuality: number | null;
  /** distinct properties the slot moves, best tier first */
  props: UseProp[];
  /** the slot's best tier; tertiary when it moves nothing ranked */
  rank: StatTier;
}

export type RankFilter = 'any' | 'primary' | 'secondary';

export interface UseQuery {
  /** null = any subject */
  subjects: ReadonlySet<string> | null;
  rank: RankFilter;
  include: ReadonlySet<string>;
  exclude: ReadonlySet<string>;
}

export function isActiveQuery(q: UseQuery): boolean {
  return q.subjects !== null || q.rank !== 'any' || q.include.size > 0 || q.exclude.size > 0;
}

/** item uuid → commodity uuid, for the items that have one (gems) */
export function itemCommodityMap(items: readonly ItemRow[]): Map<string, string> {
  return new Map(
    items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
  );
}

export function buildUses(
  blueprints: readonly BlueprintRow[],
  items: readonly ItemRow[],
  options: readonly SlotOptionRow[],
  modifiers: readonly SlotModifierRow[],
): Map<string, Use[]> {
  const typeByItem = new Map(items.map((i) => [i.uuid, i.type]));
  const typeByBp = new Map(blueprints.map((b) => [b.uuid, typeByItem.get(b.output_item_uuid)]));
  const canon = itemCommodityMap(items);

  // the data carries one modifier row per quality band — keep the keys
  const keysBySlot = new Map<string, Set<string>>();
  for (const m of modifiers) {
    const k = `${m.blueprint_uuid}|${m.slot_ordinal}`;
    const set = keysBySlot.get(k) ?? new Set<string>();
    set.add(m.property_key);
    keysBySlot.set(k, set);
  }

  const out = new Map<string, Use[]>();
  for (const o of options) {
    if (!typeByBp.has(o.blueprint_uuid)) continue;
    const raw = o.material_uuid ?? o.item_uuid;
    if (!raw) continue;
    const itemType = typeByBp.get(o.blueprint_uuid);
    const props: UseProp[] = [...(keysBySlot.get(`${o.blueprint_uuid}|${o.slot_ordinal}`) ?? [])]
      .map((key) => ({ key, tier: tierOf(itemType, key) }))
      .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]);
    const list = out.get(o.blueprint_uuid) ?? [];
    list.push({
      bpUuid: o.blueprint_uuid,
      slotOrdinal: o.slot_ordinal,
      subjectUuid: canon.get(raw) ?? raw,
      kind: o.kind,
      quantity: Number(o.quantity),
      minQuality: o.min_quality,
      props,
      rank: props[0]?.tier ?? 'tertiary',
    });
    out.set(o.blueprint_uuid, list);
  }
  return out;
}

/**
 * The uses that pass. Include: the use moves at least one included
 * property. Exclude: the use is dropped only when EVERYTHING it moves
 * is excluded — "not Integrity" hides Integrity-only slots and keeps a
 * slot that moves Integrity and something else. Exclude wins.
 */
export function matchUses(uses: readonly Use[], q: UseQuery): Use[] {
  return uses.filter((u) => {
    if (q.subjects && !q.subjects.has(u.subjectUuid)) return false;
    if (q.rank !== 'any' && u.rank !== q.rank) return false;
    if (q.include.size > 0 && !u.props.some((p) => q.include.has(p.key))) return false;
    if (q.exclude.size > 0 && u.props.length > 0 && u.props.every((p) => q.exclude.has(p.key)))
      return false;
    return true;
  });
}

/** best (lowest) rank among uses; null for none */
export function bestRank(uses: readonly Use[]): StatTier | null {
  let best: StatTier | null = null;
  for (const u of uses) {
    if (best === null || TIER_RANK[u.rank] < TIER_RANK[best]) best = u.rank;
  }
  return best;
}

export interface SubjectSummary {
  subjectUuid: string;
  /** distinct recipes the subject has a matched use in */
  recipes: number;
  /** per property: recipes where the subject moves it; the tier is the
   * best one it has among them (Integrity ranks differently per type) */
  props: Array<{ key: string; tier: StatTier; recipes: number }>;
}

/** matched uses → one line per subject, most recipes first */
export function summarize(uses: readonly Use[]): SubjectSummary[] {
  interface Acc {
    bps: Set<string>;
    props: Map<string, { tier: StatTier; bps: Set<string> }>;
  }
  const bySubject = new Map<string, Acc>();
  for (const u of uses) {
    const s: Acc = bySubject.get(u.subjectUuid) ?? { bps: new Set(), props: new Map() };
    s.bps.add(u.bpUuid);
    for (const p of u.props) {
      const e = s.props.get(p.key) ?? { tier: p.tier, bps: new Set<string>() };
      if (TIER_RANK[p.tier] < TIER_RANK[e.tier]) e.tier = p.tier;
      e.bps.add(u.bpUuid);
      s.props.set(p.key, e);
    }
    bySubject.set(u.subjectUuid, s);
  }
  return [...bySubject.entries()]
    .map(([subjectUuid, s]) => ({
      subjectUuid,
      recipes: s.bps.size,
      props: [...s.props.entries()]
        .map(([key, e]) => ({ key, tier: e.tier, recipes: e.bps.size }))
        .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.recipes - a.recipes),
    }))
    .sort((a, b) => b.recipes - a.recipes);
}

/** what a source holds: per canonical subject, quantity by quality */
export type CraftStock = ReadonlyMap<string, ReadonlyArray<{ quality: number | null; quantity: number }>>;

export interface Coverage {
  /** slots the source can fill (at once, when all of them) */
  covered: number;
  total: number;
  /** fully covered only: an UPPER estimate of the crafts the stock
   * allows — shown as "up to ~N" */
  crafts: number | null;
}

const EPS = 1e-9;

function eligible(stock: CraftStock, u: Use): number {
  const min = u.minQuality ?? 0;
  let sum = 0;
  for (const s of stock.get(u.subjectUuid) ?? []) {
    if ((s.quality ?? 0) >= min) sum += s.quantity;
  }
  return sum;
}

/**
 * How much of one recipe a stock covers. A slot is covered when one
 * of its options is held at the slot's quantity and minimum quality.
 * The craft count picks, per slot, the option the stock is deepest in
 * and shares one subject across the slots that picked it; it does not
 * search every combination of alternatives, hence "up to".
 */
export function coverage(uses: readonly Use[], stock: CraftStock): Coverage {
  const bySlot = new Map<number, Use[]>();
  for (const u of uses) {
    const list = bySlot.get(u.slotOrdinal) ?? [];
    list.push(u);
    bySlot.set(u.slotOrdinal, list);
  }
  const total = bySlot.size;
  const picks: Array<{ use: Use; have: number }> = [];
  for (const options of bySlot.values()) {
    let best: { use: Use; have: number } | null = null;
    for (const use of options) {
      if (use.quantity <= 0) continue;
      const have = eligible(stock, use);
      if (have + EPS < use.quantity) continue;
      if (!best || have / use.quantity > best.have / best.use.quantity) best = { use, have };
    }
    if (best) picks.push(best);
  }
  if (total === 0 || picks.length < total) return { covered: picks.length, total, crafts: null };

  const demand = new Map<string, { need: number; have: number }>();
  for (const { use, have } of picks) {
    const d = demand.get(use.subjectUuid) ?? { need: 0, have };
    d.need += use.quantity;
    d.have = Math.min(d.have, have);
    demand.set(use.subjectUuid, d);
  }
  let crafts = Infinity;
  for (const d of demand.values()) crafts = Math.min(crafts, Math.floor(d.have / d.need + EPS));
  // each slot fits alone but a shared material cannot fill them together
  if (crafts < 1) return { covered: total - 1, total, crafts: null };
  return { covered: total, total, crafts };
}
