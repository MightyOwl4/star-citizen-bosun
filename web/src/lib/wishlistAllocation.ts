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
 * Range claims consume ANY specified quality, BEST FIRST — the range
 * is the goal, not a filter: the fabricator goes the extra mile and
 * dredges below-range stock to fulfill (user call 2026-08-07: 50 q1000
 * + 8 q561 must craft, averaging q939). Slot outcomes use the real
 * fabricator model — the quantity-weighted blend of the mix; missing
 * units count at the goal quality (that is what you would buy).
 */
import { round2 } from '@/lib/quantity';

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

interface Claim {
  entry: AllocEntry;
  slot: AllocSlot;
}

const isRange = (s: AllocSlot) => s.max > s.min;

function blend(reserved: Reservation[], missing: number, target: number, required: number): number {
  if (required <= 0) return target;
  const sum =
    reserved.reduce((acc, r) => acc + r.quality * r.qty, 0) + missing * target;
  return Math.round(sum / required);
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
    const usable = round2(
      alloc.reserved
        .filter((r) => r.quality >= quality)
        .reduce((acc, r) => acc + r.qty, 0),
    );
    return {
      quality,
      usable,
      missing: round2(Math.max(0, alloc.required - usable)),
      anchored: alloc.reserved.some((r) => r.quality === quality),
      reservedAt: round2(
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
    byQuality.set(r.quality, round2((byQuality.get(r.quality) ?? 0) + r.qty));
  }
  const mix = [...byQuality.entries()]
    .map(([quality, qty]) => ({ quality, qty }))
    .sort((a, b) => b.quality - a.quality);
  if (mix.length === 1 && clickStops(def).includes(mix[0].quality)) return null;
  // round2 the sum — 0.58 + 0.1 is 0.6799999… in floats, and a full
  // reservation must read coverage 1, not 0.99999 (amber "100%" bug)
  const total = round2(mix.reduce((acc, m) => acc + m.qty, 0));
  return {
    quality: Math.round(mix.reduce((acc, m) => acc + m.quality * m.qty, 0) / total),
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
  stock: StockRow[],
): EntryAllocation[] {
  // shared pool — remaining quantity per stock row
  const remaining = new Map<number, number>();
  for (const s of stock) remaining.set(s.id, s.quantity);
  const bySubject = new Map<string, StockRow[]>();
  for (const s of stock) {
    const list = bySubject.get(s.subjectUuid) ?? [];
    list.push(s);
    bySubject.set(s.subjectUuid, list);
  }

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
    list.sort(
      (a, b) =>
        a.entry.tier - b.entry.tier ||
        b.slot.offset - a.slot.offset ||
        a.entry.position - b.entry.position ||
        a.slot.ordinal - b.slot.ordinal,
    );
  }

  // allocate; results keyed by entry id + slot ordinal
  const results = new Map<number, Map<number, SlotAllocation>>();
  for (const [subject, list] of claims) {
    const rows = bySubject.get(subject) ?? [];
    for (const { entry, slot } of list) {
      const required = round2(slot.qtyPerUnit * entry.count);
      const eligible = isRange(slot)
        ? // the range is the GOAL, not a filter — best-first over all
          // specified stock; the blend reports what the mix yields
          rows
            .filter((r) => r.quality !== null)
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
        const take = round2(Math.min(avail, need));
        remaining.set(r.id, round2(avail - take));
        reserved.push({ holdingId: r.id, quality: r.quality ?? slot.min, qty: take });
        need = round2(need - take);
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
        reservedTotal: round2(required - missing),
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
      const usable = round2(usableRes.reduce((acc, r) => acc + r.qty, 0));
      const missing = round2(Math.max(0, alloc.required - usable));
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

export interface CraftUnitSlot {
  ordinal: number;
  name: string;
  unit: 'scu' | 'count';
  /** the exact quality this unit's slot is filled at */
  quality: number;
  takes: { holdingId: number; take: number }[];
}

export interface CraftUnit {
  /** plain mean of the unit's slot qualities, rounded */
  productQuality: number;
  slots: CraftUnitSlot[];
}

/**
 * Crafting is precise where the wishlist is a running target (user
 * call 2026-08-09): per slot, whole units are cut per quality bracket
 * of the RESERVED stock (floor(bracketQty / perUnit), best quality
 * first) — crumbs that would force a blend stay behind. But blends
 * are the FALLBACK (2026-08-10): a slot with no exact-tier unit at
 * all offers the fabricator's average of its reserve instead — the
 * mixed pile is genuinely craftable, and the recorded slot quality is
 * the blend. The craftable count is the scarcest slot's cut, and
 * unit k wears the k-th best qualities across slots.
 */
export function planEntryCrafts(
  entry: AllocEntry,
  alloc: EntryAllocation,
  /** crafting is location-specific (2026-08-10): only these holding
   * ids may feed the craft — mats elsewhere count as non-existent */
  eligible?: ReadonlySet<number>,
): CraftUnit[] {
  const perSlot = entry.slots.map((def) => {
    const sa = alloc.slots.find((s) => s.ordinal === def.ordinal);
    if (!sa || def.qtyPerUnit <= 0) return [];
    const reserved = eligible
      ? sa.reserved.filter((r) => eligible.has(r.holdingId))
      : sa.reserved;
    // bracket the reservations by quality, best first, keeping the
    // per-holding rows for the takes
    const brackets = new Map<number, Reservation[]>();
    for (const r of reserved) {
      const list = brackets.get(r.quality) ?? [];
      list.push(r);
      brackets.set(r.quality, list);
    }
    const units: CraftUnitSlot[] = [];
    for (const [quality, rows] of [...brackets.entries()].sort(([a], [b]) => b - a)) {
      const total = round2(rows.reduce((acc, r) => acc + r.qty, 0));
      const cut = Math.floor(total / def.qtyPerUnit + 1e-9);
      // drain smallest reservations first — crafting eats the crumbs
      const pool = rows
        .map((r) => ({ holdingId: r.holdingId, left: r.qty }))
        .sort((a, b) => a.left - b.left);
      for (let k = 0; k < cut; k++) {
        const takes: CraftUnitSlot['takes'] = [];
        let need = def.qtyPerUnit;
        for (const p of pool) {
          if (need <= 0) break;
          if (p.left <= 0) continue;
          const take = Math.min(p.left, need);
          p.left = round2(p.left - take);
          need = round2(need - take);
          takes.push({ holdingId: p.holdingId, take });
        }
        units.push({ ordinal: def.ordinal, name: def.name, unit: def.unit, quality, takes });
      }
    }
    // blend as FALLBACK, never as extension: when no single bracket
    // covers even one unit, the fabricator's average IS the offer (the
    // Helix's mixed iron reserve) — but when exact units exist, crumbs
    // stay behind rather than blending a bonus unit (the A03 rule)
    if (units.length === 0) {
      const totalReserved = round2(reserved.reduce((acc, r) => acc + r.qty, 0));
      const cut = Math.floor(totalReserved / def.qtyPerUnit + 1e-9);
      const pool = [...reserved]
        .sort((a, b) => b.quality - a.quality || a.qty - b.qty)
        .map((r) => ({ holdingId: r.holdingId, quality: r.quality, left: r.qty }));
      for (let k = 0; k < cut; k++) {
        const takes: CraftUnitSlot['takes'] = [];
        let need = def.qtyPerUnit;
        let weighted = 0;
        for (const p of pool) {
          if (need <= 0) break;
          if (p.left <= 0) continue;
          const take = Math.min(p.left, need);
          p.left = round2(p.left - take);
          need = round2(need - take);
          weighted += p.quality * take;
          takes.push({ holdingId: p.holdingId, take });
        }
        units.push({
          ordinal: def.ordinal,
          name: def.name,
          unit: def.unit,
          quality: Math.round(weighted / def.qtyPerUnit),
          takes,
        });
      }
    }
    return units;
  });
  const craftable = perSlot.length ? Math.min(...perSlot.map((u) => u.length)) : 0;
  const out: CraftUnit[] = [];
  for (let k = 0; k < craftable; k++) {
    const slots = perSlot.map((u) => u[k]);
    out.push({
      productQuality: Math.round(
        slots.reduce((acc, s) => acc + s.quality, 0) / slots.length,
      ),
      slots,
    });
  }
  return out;
}

/**
 * The best crafting location for an entry: candidates are the
 * locations its reservations touch; each is planned in isolation
 * (mats elsewhere count as non-existent — the game's rule) and the
 * richest wins. Deterministic tie-break by location uuid.
 */
export function bestCraftLocation(
  entry: AllocEntry,
  alloc: EntryAllocation,
  locationOf: ReadonlyMap<number, string>,
): { locationUuid: string | null; units: CraftUnit[] } {
  const candidates = new Set<string>();
  for (const s of alloc.slots) {
    for (const r of s.reserved) {
      const loc = locationOf.get(r.holdingId);
      if (loc) candidates.add(loc);
    }
  }
  let best: { locationUuid: string | null; units: CraftUnit[] } = {
    locationUuid: null,
    units: [],
  };
  for (const loc of [...candidates].sort()) {
    const eligible = new Set(
      [...locationOf].filter(([, l]) => l === loc).map(([id]) => id),
    );
    const units = planEntryCrafts(entry, alloc, eligible);
    if (units.length > best.units.length) best = { locationUuid: loc, units };
  }
  return best;
}
