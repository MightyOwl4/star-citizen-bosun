import type { EstimateRow, QualityTierRow, VehicleRow } from './catalog.ts';

// ---------- name matching (mirrors web/src/lib/fleetImport.ts) ----------

export function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Quest-reward variants are functionally the base hull (spec 013 rule):
// collapse to base in matching/pickers.
const VARIANT_SLUG = /-(collector|btala)\b/;
const VARIANT_NAME = /\b(wikelo|pyam exec|alliance)\b/i;

export function isFlyableHull(
  v: Pick<VehicleRow, 'name' | 'slug' | 'production_status'>,
): boolean {
  if (v.production_status !== 'flight-ready') return false;
  if (v.slug && VARIANT_SLUG.test(v.slug)) return false;
  return !VARIANT_NAME.test(v.name);
}

/** One hull per display name; the base hull is the shortest slug. */
export function baseHulls(vehicles: readonly VehicleRow[]): VehicleRow[] {
  const byName = new Map<string, VehicleRow>();
  for (const v of vehicles) {
    if (!isFlyableHull(v)) continue;
    const prev = byName.get(v.name);
    if (!prev || (v.slug?.length ?? 99) < (prev.slug?.length ?? 99)) {
      byName.set(v.name, v);
    }
  }
  return [...byName.values()];
}

/** Rank a fuzzy name hit: exact > startsWith > includes > none. */
export function matchScore(name: string, query: string): number {
  const key = normalizeKey(name);
  const q = normalizeKey(query);
  if (q.length < 2) return 0;
  if (key === q) return 3;
  if (key.startsWith(q)) return 2;
  if (key.includes(q)) return 1;
  return 0;
}

// ---------- quality (mirrors web/src/lib/quality.ts + specialTiers.ts) ----------

export const DISMANTLE_QUALITY = 500;
export const SHOP_QUALITY = 0;

/** UEX market brackets — NOT the in-game gradation tiers. */
export function uexBracketFor(quality: number): number {
  if (quality <= 0) return 0;
  if (quality <= 499) return 1;
  if (quality <= 599) return 2;
  if (quality <= 699) return 3;
  if (quality <= 799) return 4;
  if (quality <= 899) return 5;
  if (quality <= 949) return 6;
  return 7;
}

export interface TierNote {
  tier_index: number;
  quality_value: number;
  bracket: [number, number];
  kind: 'gradation' | 'dismantle' | 'shop';
  note?: string;
}

/** Annotate the q0/q500 outliers so callers never mistake them for gradations. */
export function tierNotes(tiers: readonly QualityTierRow[]): TierNote[] {
  return tiers.map((t) => ({
    tier_index: t.tier_index,
    quality_value: t.quality_value,
    bracket: [t.bracket_min, t.bracket_max],
    kind: t.kind,
    ...(t.kind === 'shop'
      ? { note: 'q0 — shop-bought stock, not a mined gradation' }
      : t.kind === 'dismantle'
        ? { note: 'q500 — dismantle output of shop/loot items (crafted items return their INPUT qualities instead)' }
        : {}),
  }));
}

// ---------- craft outcome math (mirrors web/src/lib/craftQuality.ts) ----------

export interface ModifierSegment {
  start_quality: number;
  end_quality: number;
  modifier_at_start: number;
  modifier_at_end: number;
}

/** Linear within [start, end], clamped outside. */
export function modifierAt(m: ModifierSegment, quality: number): number {
  if (m.end_quality === m.start_quality) return m.modifier_at_end;
  const t = Math.min(
    1,
    Math.max(0, (quality - m.start_quality) / (m.end_quality - m.start_quality)),
  );
  return m.modifier_at_start + (m.modifier_at_end - m.modifier_at_start) * t;
}

/** Piecewise: the containing segment wins; outside all, the nearest clamps. */
export function evaluatePiecewise(
  segments: readonly ModifierSegment[],
  quality: number,
): number | null {
  if (segments.length === 0) return null;
  const containing = segments.find(
    (m) => quality >= m.start_quality && quality <= m.end_quality,
  );
  if (containing) return modifierAt(containing, quality);
  const distance = (m: ModifierSegment): number =>
    quality < m.start_quality ? m.start_quality - quality : quality - m.end_quality;
  const nearest = [...segments].sort((a, b) => distance(a) - distance(b))[0];
  return modifierAt(nearest, quality);
}

/** Additive properties: the modifier IS the delta (pips), not a multiplier. */
export const ADDITIVE_PROPS = new Set(['itemresource_powergeneration']);

/** CALIBRATED MODEL, not datamined gospel: displayed crafted-item % ≈
 * average input quality × 0.04 (theoretical max 40% at all-q1000).
 * Calibration: maintainer's Helix II (copper q958 + sadaryx q797 +
 * dismantle-grade iron) shows ~30%, patch 4.10. Verify in game. */
export function predictedPercent(avgQuality: number): number {
  return Math.round(avgQuality * 0.04 * 10) / 10;
}

// ---------- market estimates (mirrors web/src/lib/trade.ts) ----------

/** Estimates stay per EXACT quality. The nearest estimate may answer only
 * within the same UEX bracket; ties go to the higher quality. */
export function nearestEstimate(
  list: readonly EstimateRow[] | null | undefined,
  quality: number | null,
  operation: 'buy' | 'sell',
): EstimateRow | null {
  if (!list || quality === null) return null;
  const bracket = uexBracketFor(quality);
  let best: EstimateRow | null = null;
  for (const e of list) {
    if (e.operation !== operation) continue;
    if (uexBracketFor(e.quality) !== bracket) continue;
    const d = Math.abs(e.quality - quality);
    const bd = best === null ? Infinity : Math.abs(best.quality - quality);
    if (d < bd || (d === bd && best !== null && e.quality > best.quality)) {
      best = e;
    }
  }
  return best;
}

/** 064: the unit an estimate is in — the good's native unit. A row
 * written before it is per SCU. */
export function estimateUnit(e: EstimateRow): 'scu' | 'piece' {
  return e.unit ?? 'scu';
}

/** 064: the estimate's price, in estimateUnit(e). */
export function estimatePrice(e: EstimateRow): number {
  return Number(e.unit_price ?? e.price_per_scu);
}

export function blendWindowLabel(e: EstimateRow): string {
  switch (e.blend_window) {
    case 'week':
      return 'this patch, last week';
    case 'month':
      return 'this patch, last month';
    case 'previous_patch':
      return 'PREVIOUS patch, first week';
    case 'benchmark':
      return `long-term benchmark: ${e.benchmark_days ?? '?'} days across ${e.benchmark_patches ?? '?'} patches`;
  }
}

/** The evidence line the Trade view shows next to the ⚠ glyph. */
export function evidenceLine(e: EstimateRow): string {
  const other = e.n_excluded - e.n_storefront - e.n_sold_out;
  return (
    `${e.n_reliable + e.n_unclassified} listings (${e.n_reliable} reliable)` +
    ` · ${e.n_storefront} storefront · ${e.n_sold_out} sold-out · ${other} other ignored`
  );
}

/**
 * Pips a ship gets from ALL its power plants running together. Plants do
 * not sum: each gives its output divided by the number of plants
 * (rounded), plus its size for every OTHER plant on board.
 *   total = Σ round(output_i / n) + (n − 1) · Σ size_i
 * Source: the Star Citizen Wiki's data dumper (octfx/ScDataDumper,
 * EmissionAggregator) — community-derived, checked against the wiki's
 * ship totals for 2-plant hulls of size 2, 3 and 4 and two in-game reads.
 * One plant alone gives its full output.
 */
export const MAX_ACTIVE_SHIELDS = 2;

export function combinedPower(plants: readonly { output: number; size: number }[]): number | null {
  const live = plants.filter((p) => p.output > 0);
  const n = live.length;
  if (n === 0) return null;
  let total = 0;
  for (const p of live) total += Math.round(p.output / n) + (n - 1) * p.size;
  return total;
}
