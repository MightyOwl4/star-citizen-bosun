/**
 * Wishlist allocation engine (feature 015) — pure and heavily tested.
 *
 * Allocation runs PER MATERIAL: every entry's claim on a subject is
 * ordered by (tier ASC, offset DESC, position ASC) — the TIER is the
 * supreme designation (user call 2026-08-04: "tier beats all"); an
 * offset reorders claims only WITHIN a tier, never across. Offsets
 * are PER SLOT (00034): one entry can consume the same material in
 * two slots of different importance (FR-76's twin Stileron slots).
 * Stock is a shared pool: what one claim reserves, the next cannot
 * touch.
 *
 * Precise claims consume the exact configured quality only (material
 * stock always carries a quality since 00032; null-quality rows are
 * item-kind loot and count as the target for precise claims — the
 * craft-consumption rule — but can never push toward a range goal).
 * Range claims consume specified quality INSIDE THE RANGE only, best
 * first — both ends are real boundaries. Stock BELOW the min counts
 * only as a top-up that completes the slot while the whole mix still
 * averages inside the range (user call 2026-12-24, narrowing the
 * 2026-08-07 "dredge to fulfill" rule: 50 q1000 + 8 q561 is a fine
 * Σq939 for a 906–1000 wish, but a 972–1000 wish shown as stocked by
 * a q330 pile is noise; otherwise the wish stays missing). Stock
 * ABOVE the max is never touched (user call 2026-11-21: a q970 Iron
 * is a flex a 710–874 wish has no business locking; the explicit
 * boundary is the ceiling). An operator's craft pick (036) is the one
 * way to spend an out-of-range quality. Slot outcomes use the real
 * fabricator model — the quantity-weighted blend of the mix; missing
 * units count at the goal quality (that is what you would buy).
 */
import { round3 } from '@/lib/quantity';

export interface AllocSlot {
  ordinal: number;
  subjectUuid: string;
  name: string;
  /** recipe quantity for ONE craft */
  qtyPerUnit: number;
  unit: 'scu' | 'count';
  /** precise: min === max */
  min: number;
  max: number;
  /** snap stops ascending (tier constants); may be empty */
  stops: number[];
  /** priority offset — reorders this slot's claim within its tier */
  offset: number;
}

export interface AllocEntry {
  id: number;
  /** 0 must-have · 1 desired · 2 nice-to-have */
  tier: number;
  /** order within the tier */
  position: number;
  /** craft ×N */
  count: number;
  slots: AllocSlot[];
}

export interface StockRow {
  id: number;
  subjectUuid: string;
  quality: number | null;
  quantity: number;
}

export interface Reservation {
  holdingId: number;
  quality: number;
  qty: number;
}

export interface SlotAllocation {
  ordinal: number;
  subjectUuid: string;
  name: string;
  unit: 'scu' | 'count';
  required: number;
  reserved: Reservation[];
  reservedTotal: number;
  missing: number;
  /** the goal: precise q, or the range max */
  targetQuality: number;
  /** quantity-weighted blend of reserved + missing-at-goal */
  blendedQuality: number;
}

export interface ClickSlot {
  ordinal: number;
  subjectUuid: string;
  /** this slot's target quality at the click */
  quality: number;
  /** reserved units usable toward the click (quality ≥ click target) */
  usable: number;
  missing: number;
  blendedQuality: number;
}

export interface ClickProjection {
  click: number;
  slots: ClickSlot[];
  /** plain mean of slot blends (the craft model) */
  productQuality: number;
}

export interface EntryAllocation {
  entryId: number;
  slots: SlotAllocation[];
  productQuality: number;
  /** one row per in-range snap stop; null for precise entries */
  clicks: ClickProjection[] | null;
}

export interface Claim {
  entry: AllocEntry;
  slot: AllocSlot;
}

/** Allocation order (015): tier ASC — the supreme designation, "tier
 * beats all" (user call 2026-08-04) — then offset DESC within the
 * tier, then entry position, then slot ordinal. Exported so future
 * allocation stages (lenses) rank claims by the same doctrine. */
export const compareClaims = (a: Claim, b: Claim): number =>
  a.entry.tier - b.entry.tier ||
  b.slot.offset - a.slot.offset ||
  a.entry.position - b.entry.position ||
  a.slot.ordinal - b.slot.ordinal;

/**
 * The shared stock pool (adopt-now #4, docs/lenses-orgs-feasibility.md):
 * what one claim drains, the next cannot touch. First-class so a pool
 * can outlive one allocateWishlist() call — later stages (personal
 * reserves, lenses) drain the SAME pool the wishlist already claimed
 * from, keeping the one-global-pass invariant.
 */
export interface StockPool {
  /** remaining quantity per stock row id */
  remaining: Map<number, number>;
  bySubject: Map<string, StockRow[]>;
}

export function makeStockPool(stock: StockRow[]): StockPool {
  const remaining = new Map<number, number>();
  for (const s of stock) remaining.set(s.id, s.quantity);
  const bySubject = new Map<string, StockRow[]>();
  for (const s of stock) {
    const list = bySubject.get(s.subjectUuid) ?? [];
    list.push(s);
    bySubject.set(s.subjectUuid, list);
  }
  return { remaining, bySubject };
}

const isRange = (s: AllocSlot) => s.max > s.min;

/**
 * A slot's average quality as the fabricator states it: rounded DOWN
 * (field-checked 2027-01-02 on a Spicule: 898.9 reads 898, 964.5
 * reads 964, and the stats follow the whole number). The epsilon
 * keeps an exact average from dropping one on float noise.
 */
export const slotAverage = (q: number): number => Math.floor(q + 1e-6);

function blend(reserved: Reservation[], missing: number, target: number, required: number): number {
  if (required <= 0) return target;
  const sum =
    reserved.reduce((acc, r) => acc + r.quality * r.qty, 0) + missing * target;
  return slotAverage(sum / required);
}

/** The slot's snap stops inside [min, max]; synthesized endpoints when
 * none are known (free-mode ranges). The range MAX earns a rung even
 * off the ladder — it is the goal ("dream target") — but a non-stop
 * MIN does not: no material exists between tier constants, so a click
 * there prices fiction (the Helix's Sadaryx slot carries blueprint
 * min_quality 481 and fabricated a weird q481 rung). */
export function clickStops(slot: AllocSlot): number[] {
  if (!isRange(slot)) return [slot.min];
  const inRange = slot.stops.filter((v) => v >= slot.min && v <= slot.max);
  if (inRange.length === 0) return [slot.min, slot.max];
  const stops = [...inRange];
  if (stops[stops.length - 1] !== slot.max) stops.push(slot.max);
  return stops;
}

export interface SlotStep {
  quality: number;
  /** reserved units usable toward this stop (quality ≥ stop) */
  usable: number;
  missing: number;
  /** some reserved stock sits exactly AT this stop — a covered but
   * unanchored stop is jumped over by higher-quality stock */
  anchored: boolean;
  /** reserved units in THIS stop's bracket [stop, next stop) — the
   * stop's own contribution to the mix, what its percent shows */
  reservedAt: number;
}

/**
 * Per snap-stop coverage of ONE slot — the chevron ladder: toward a
 * stop T only reserved units with quality ≥ T count; what remains is
 * missing, priced by the caller AT T's bracket. `reservedAt` slices
 * the reserved mix per bracket so percents decompose the pile instead
 * of restating cumulative coverage on every rung.
 */
export function slotSteps(def: AllocSlot, alloc: SlotAllocation): SlotStep[] {
  const stops = clickStops(def);
  return stops.map((quality, i) => {
    const next = stops[i + 1] ?? Infinity;
    const usable = round3(
      alloc.reserved
        .filter((r) => r.quality >= quality)
        .reduce((acc, r) => acc + r.qty, 0),
    );
    return {
      quality,
      usable,
      missing: round3(Math.max(0, alloc.required - usable)),
      anchored: alloc.reserved.some((r) => r.quality === quality),
      reservedAt: round3(
        alloc.reserved
          .filter((r) => r.quality >= quality && r.quality < next)
          .reduce((acc, r) => acc + r.qty, 0),
      ),
    };
  });
}

export interface DynamicStep {
  /** quantity-weighted mean of the RESERVED units (what the pile is
   * worth so far) — NOT padded with missing units */
  quality: number;
  /** reserved stock aggregated by quality, best first */
  mix: { quality: number; qty: number }[];
  /** reservedTotal / required, 0..1 */
  coverage: number;
}

/**
 * The fabricator mixes qualities and averages them (field-verified:
 * 20 × q1000 + 38 × q965 crafted a slot at q977). When the reserved
 * stock forms a blend no tier stop can claim — a multi-quality mix, or
 * single-quality stock off the ladder — this is the calculated "Σ"
 * chevron: the blend quality of the pile, plus how much of the
 * requirement that pile is. Null when nothing is reserved, or when a
 * single-quality pile sits exactly on a stop (that stop's own state
 * already says it all).
 */
export function dynamicStep(def: AllocSlot, alloc: SlotAllocation): DynamicStep | null {
  if (alloc.reserved.length === 0 || alloc.required <= 0) return null;
  const byQuality = new Map<number, number>();
  for (const r of alloc.reserved) {
    byQuality.set(r.quality, round3((byQuality.get(r.quality) ?? 0) + r.qty));
  }
  const mix = [...byQuality.entries()]
    .map(([quality, qty]) => ({ quality, qty }))
    .sort((a, b) => b.quality - a.quality);
  if (mix.length === 1 && clickStops(def).includes(mix[0].quality)) return null;
  // round3 the sum — 0.58 + 0.1 is 0.6799999… in floats, and a full
  // reservation must read coverage 1, not 0.99999 (amber "100%" bug)
  const total = round3(mix.reduce((acc, m) => acc + m.qty, 0));
  return {
    quality: slotAverage(mix.reduce((acc, m) => acc + m.quality * m.qty, 0) / total),
    mix,
    coverage: Math.min(1, total / alloc.required),
  };
}

/**
 * Gem bridge: blueprints claim gems as ITEMS while holdings store them
 * under the commodity material's identity (items.commodity_uuid, same
 * linkage the Materials aggregation uses). Inverts the link so stock
 * can be re-keyed into the slots' subject space — only where the
 * reverse is unique (gems are 1:1; the many suits sharing one EVA-fuel
 * commodity stay unmapped rather than picking a winner).
 */
export function uniqueItemByCommodity(
  items: { uuid: string; commodity_uuid: string | null }[],
): Map<string, string> {
  const count = new Map<string, number>();
  for (const i of items) {
    if (i.commodity_uuid !== null) {
      count.set(i.commodity_uuid, (count.get(i.commodity_uuid) ?? 0) + 1);
    }
  }
  return new Map(
    items
      .filter((i) => i.commodity_uuid !== null && count.get(i.commodity_uuid!) === 1)
      .map((i) => [i.commodity_uuid!, i.uuid]),
  );
}

export function allocateWishlist(
  entries: AllocEntry[],
  stock: StockRow[] | StockPool,
  /** craft-dialog picks (036): slot ordinal → the ONE exact quality
   * that slot may consume — the operator's "don't burn the q960".
   * Single-entry planning machinery; multi-entry callers pass none. */
  picks?: ReadonlyMap<number, number>,
): EntryAllocation[] {
  // a passed-in pool persists its drain across calls; an array is a
  // fresh single-use pool (the classic call shape)
  const { remaining, bySubject } = Array.isArray(stock) ? makeStockPool(stock) : stock;

  // claims per subject, in allocation order
  const claims = new Map<string, Claim[]>();
  for (const entry of entries) {
    for (const slot of entry.slots) {
      const list = claims.get(slot.subjectUuid) ?? [];
      list.push({ entry, slot });
      claims.set(slot.subjectUuid, list);
    }
  }
  for (const list of claims.values()) {
    list.sort(compareClaims);
  }

  // allocate; results keyed by entry id + slot ordinal
  const results = new Map<number, Map<number, SlotAllocation>>();
  for (const [subject, list] of claims) {
    const rows = bySubject.get(subject) ?? [];
    for (const { entry, slot } of list) {
      const required = round3(slot.qtyPerUnit * entry.count);
      const pick = picks?.get(slot.ordinal);
      const eligible =
        pick !== undefined
          ? // an operator's pick (036): ONLY that exact quality —
            // materials always carry one, so no null-loot rule here
            rows.filter((r) => r.quality === pick)
          : isRange(slot)
            ? // the range is a FILTER at both ends — best-first over the
              // specified stock inside it (above the max is over-spec the
              // wish must not hold; below the min only joins through the
              // dredge after this pass); the blend reports what the mix
              // yields
              rows
                .filter(
                  (r) => r.quality !== null && r.quality >= slot.min && r.quality <= slot.max,
                )
                .sort((a, b) => b.quality! - a.quality!)
            : // precise: exact quality; null-quality (item loot) counts as
              // the target, consumed after specified stock
              rows
                .filter((r) => r.quality === slot.min || r.quality === null)
                .sort((a, b) => Number(a.quality === null) - Number(b.quality === null));
      const reserved: Reservation[] = [];
      let need = required;
      for (const r of eligible) {
        if (need <= 0) break;
        const avail = remaining.get(r.id) ?? 0;
        if (avail <= 0) continue;
        const take = round3(Math.min(avail, need));
        remaining.set(r.id, round3(avail - take));
        reserved.push({ holdingId: r.id, quality: r.quality ?? slot.min, qty: take });
        need = round3(need - take);
      }
      // the dredge: below-range stock may top a ranged slot up ONLY
      // when it completes the slot and the whole mix still averages
      // inside the range — all or nothing, best-first (the highest
      // below-range stock gives the best average, so if this fill
      // misses the floor no other does)
      if (need > 0 && pick === undefined && isRange(slot) && reserved.length > 0) {
        const below = rows
          .filter((r) => r.quality !== null && r.quality < slot.min)
          .sort((a, b) => b.quality! - a.quality!);
        const extra: Reservation[] = [];
        let left = need;
        for (const r of below) {
          if (left <= 0) break;
          const avail = remaining.get(r.id) ?? 0;
          if (avail <= 0) continue;
          const take = round3(Math.min(avail, left));
          extra.push({ holdingId: r.id, quality: r.quality!, qty: take });
          left = round3(left - take);
        }
        if (left <= 0 && blend([...reserved, ...extra], 0, slot.max, required) >= slot.min) {
          for (const x of extra) {
            remaining.set(x.holdingId, round3((remaining.get(x.holdingId) ?? 0) - x.qty));
            reserved.push(x);
          }
          need = 0;
        }
      }
      const missing = Math.max(0, need);
      const target = slot.max;
      const entrySlots = results.get(entry.id) ?? new Map<number, SlotAllocation>();
      entrySlots.set(slot.ordinal, {
        ordinal: slot.ordinal,
        subjectUuid: slot.subjectUuid,
        name: slot.name,
        unit: slot.unit,
        required,
        reserved,
        reservedTotal: round3(required - missing),
        missing,
        targetQuality: target,
        blendedQuality: blend(reserved, missing, target, required),
      });
      results.set(entry.id, entrySlots);
    }
  }

  return entries.map((entry) => {
    const slots = entry.slots
      .map((s) => results.get(entry.id)!.get(s.ordinal)!)
      .sort((a, b) => a.ordinal - b.ordinal);
    const productQuality = slots.length
      ? Math.round(slots.reduce((acc, s) => acc + s.blendedQuality, 0) / slots.length)
      : 0;
    const hasRange = entry.slots.some(isRange);
    return {
      entryId: entry.id,
      slots,
      productQuality,
      clicks: hasRange ? projectClicks(entry, slots) : null,
    };
  });
}

/**
 * One projection per click: slots align by stop index (shorter slots
 * clamp to their max). Toward a click target T, only reserved units
 * with quality ≥ T count — lower stock would drag the blend under the
 * goal; what remains is missing, priced by the caller AT T.
 */
function projectClicks(entry: AllocEntry, slots: SlotAllocation[]): ClickProjection[] {
  const stopsPerSlot = entry.slots.map(clickStops);
  const clickCount = Math.max(...stopsPerSlot.map((s) => s.length));
  const out: ClickProjection[] = [];
  for (let k = 0; k < clickCount; k++) {
    const clickSlots: ClickSlot[] = entry.slots.map((slot, i) => {
      const alloc = slots.find((s) => s.ordinal === slot.ordinal)!;
      const stops = stopsPerSlot[i];
      const target = stops[Math.min(k, stops.length - 1)];
      const usableRes = alloc.reserved.filter((r) => r.quality >= target);
      const usable = round3(usableRes.reduce((acc, r) => acc + r.qty, 0));
      const missing = round3(Math.max(0, alloc.required - usable));
      return {
        ordinal: slot.ordinal,
        subjectUuid: slot.subjectUuid,
        quality: target,
        usable,
        missing,
        blendedQuality: blend(usableRes, missing, target, alloc.required),
      };
    });
    out.push({
      click: k,
      slots: clickSlots,
      productQuality: clickSlots.length
        ? Math.round(
            clickSlots.reduce((acc, s) => acc + s.blendedQuality, 0) / clickSlots.length,
          )
        : 0,
    });
  }
  return out;
}

/**
 * The best FULFILLABLE quality of a slot right now: the full mix's
 * blend when everything required is reserved, else the highest snap
 * stop the stock covers outright, else null. What the card shows
 * after the property name (QoL, 2026-09-07).
 */
export function bestFulfillableQuality(def: AllocSlot, alloc: SlotAllocation): number | null {
  const dyn = dynamicStep(def, alloc);
  if (dyn !== null && dyn.coverage >= 1) return dyn.quality;
  const covered = slotSteps(def, alloc)
    .filter((st) => st.missing <= 0)
    .map((st) => st.quality);
  return covered.length > 0 ? Math.max(...covered) : null;
}

/**
 * The kiosk runs 2 work orders and queues 4 (field-observed
 * 2026-08-11) — a batch of ×N splits into N orders, so ×6 is the
 * largest single fab job and the largest batch one blend can cover.
 */
export const FAB_BATCH_LIMIT = 6;

export interface CraftUnitSlot {
  ordinal: number;
  name: string;
  unit: 'scu' | 'count';
  /** the batch-wide blend this unit's slot is filled at */
  quality: number;
  takes: { holdingId: number; take: number }[];
}

export interface CraftUnit {
  /** plain mean of the unit's slot qualities, rounded */
  productQuality: number;
  slots: CraftUnitSlot[];
}

/**
 * Crafting mimics the fabricator's batch model (field-verified
 * 2026-08-11, the A03 kiosk): a batch of N fills each slot BEST-FIRST
 * over the whole batch quantity (the "Max quality" autofill), and the
 * slot's Avg. Q is the quantity-weighted blend of that fill — every
 * product of the batch comes out identical. Averaging is batch-wide,
 * never per unit: crumbs top the batch up (0.04 SCU of q957 lifted a
 * q925 pair to q936) instead of staying behind — which also means the
 * blend depends on the batch SIZE, so callers replan per size rather
 * than slicing a fixed plan. The per-unit takes just chunk the batch
 * fill for deduction bookkeeping (one craft_item() per unit).
 *
 * Returns [] when the stock cannot fully fill a batch of `size`, or
 * when `size` exceeds what the fab can take as one job.
 */
export function planCraftBatch(
  entry: AllocEntry,
  stock: StockRow[],
  size: number,
  /** per-slot exact-quality picks (036) — see allocateWishlist */
  picks?: ReadonlyMap<number, number>,
): CraftUnit[] {
  if (size <= 0 || size > FAB_BATCH_LIMIT) return [];
  const [alloc] = allocateWishlist([{ ...entry, count: size }], stock, picks);
  if (alloc.slots.some((s) => s.missing > 0)) return [];
  const perSlot = entry.slots.map((def) => {
    const sa = alloc.slots.find((s) => s.ordinal === def.ordinal)!;
    // missing is 0, so the blend is the reserve's own average — the
    // batch-wide Avg. Q every unit of this slot records
    const quality = sa.blendedQuality;
    const pool = sa.reserved.map((r) => ({ holdingId: r.holdingId, left: r.qty }));
    const units: CraftUnitSlot[] = [];
    for (let k = 0; k < size; k++) {
      const takes: CraftUnitSlot['takes'] = [];
      let need = def.qtyPerUnit;
      for (const p of pool) {
        if (need <= 0) break;
        if (p.left <= 0) continue;
        const take = round3(Math.min(p.left, need));
        p.left = round3(p.left - take);
        need = round3(need - take);
        takes.push({ holdingId: p.holdingId, take });
      }
      units.push({ ordinal: def.ordinal, name: def.name, unit: def.unit, quality, takes });
    }
    return units;
  });
  const out: CraftUnit[] = [];
  for (let k = 0; k < size; k++) {
    out.push({
      productQuality: alloc.productQuality,
      slots: perSlot.map((u) => u[k]),
    });
  }
  return out;
}

/**
 * The largest batch this stock fully fills, capped by the remaining
 * wish and by the fab's queue. Linear scan down — feasibility is
 * monotone in the batch size and the cap keeps it ≤ 6 anyway.
 */
export function maxCraftable(
  entry: AllocEntry,
  stock: StockRow[],
  /** must match the picks given to planCraftBatch, or the ± counter
   * and the plan disagree (an empty plan blanks the ingredient grid) */
  picks?: ReadonlyMap<number, number>,
): number {
  for (let n = Math.min(entry.count, FAB_BATCH_LIMIT); n >= 1; n--) {
    const [alloc] = allocateWishlist([{ ...entry, count: n }], stock, picks);
    if (alloc.slots.every((s) => s.missing === 0)) return n;
  }
  return 0;
}

/**
 * What this entry crafts at ONE location: reallocate against only that
 * location's stock (mats elsewhere count as non-existent — the game's
 * rule), then plan the batch (the full craftable size unless a smaller
 * one is asked). Independent of the wishlist's global, location-blind
 * reservation, which may have parked a slot's best stock in a
 * different hangar. The DB's craft_item() guard is the final
 * enforcement.
 */
export function craftAtLocation(
  entry: AllocEntry,
  locationStock: StockRow[],
  size?: number,
): CraftUnit[] {
  const max = maxCraftable(entry, locationStock);
  return planCraftBatch(entry, locationStock, Math.min(size ?? max, max));
}
