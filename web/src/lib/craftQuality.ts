/**
 * Quality math for the crafting workbench (feature 004). Modifier
 * curves are linear between (start_quality, modifier_at_start) and
 * (end_quality, modifier_at_end), clamped outside — matching the
 * scmdb-extracted game model.
 */
import type { SlotModifierRow } from '@/types/crafting';

export function modifierAt(m: SlotModifierRow, quality: number): number | null {
  if (m.modifier_at_start === null || m.modifier_at_end === null) return null;
  const start = m.start_quality ?? 0;
  const end = m.end_quality ?? 1000;
  if (end === start) return m.modifier_at_end;
  const t = Math.min(1, Math.max(0, (quality - start) / (end - start)));
  return m.modifier_at_start + (m.modifier_at_end - m.modifier_at_start) * t;
}

/**
 * A property can carry several modifier segments (piecewise linear).
 * Evaluate at q: the segment whose [start, end] contains q wins; when
 * q falls outside all segments, the nearest segment's clamped value
 * applies. Null when nothing is evaluable.
 */
export function evaluatePiecewise(
  segments: readonly SlotModifierRow[],
  quality: number,
): number | null {
  if (segments.length === 0) return null;
  const containing = segments.find(
    (m) => quality >= (m.start_quality ?? 0) && quality <= (m.end_quality ?? 1000),
  );
  if (containing) return modifierAt(containing, quality);
  const distance = (m: SlotModifierRow): number => {
    const start = m.start_quality ?? 0;
    const end = m.end_quality ?? 1000;
    return quality < start ? start - quality : quality - end;
  };
  const nearest = [...segments].sort((a, b) => distance(a) - distance(b))[0];
  return modifierAt(nearest, quality);
}

/** Nearest snap stop; returns the input unchanged when no stops exist. */
export function snapToStops(quality: number, stops: readonly number[]): number {
  if (stops.length === 0) return quality;
  return stops.reduce((best, v) =>
    Math.abs(v - quality) < Math.abs(best - quality) ? v : best,
  );
}

export function formatCraftTime(seconds: number): string {
  // sub-minute recipes exist (mission parts: 10 s) — "0m" reads as broken
  if (seconds > 0 && seconds < 60) return `${Math.round(seconds)}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Additive properties: the modifier value IS the delta (pips), not a
 * multiplier — the q500 band carries 0, not 1. Everything else in the
 * data runs ×0.8–1.2 (surveyed 2026-08-24 across every modifier row).
 */
const ADDITIVE_PROPS = new Set(['itemresource_powergeneration']);

export const isAdditiveProp = (key: string | null | undefined): boolean =>
  key != null && ADDITIVE_PROPS.has(key);

/** raw modifier value → delta: multipliers measure from 1, additive from 0 */
export const modifierDelta = (key: string | null | undefined, m: number): number =>
  isAdditiveProp(key) ? m : m - 1;

/** additive props don't speak percent: "+1 pip", "+0 pips", "-2 pips" */
export function formatDelta(
  key: string | null | undefined,
  delta: number,
  digits: number,
): string {
  if (!isAdditiveProp(key)) return signedPct(delta * 100, digits);
  const n = Math.round(delta);
  return `${n >= 0 ? '+' : ''}${n} pip${Math.abs(n) === 1 ? '' : 's'}`;
}

/** "+5.66%", "-10.32%" — but a value that rounds to zero is just
 * "0.00%", no sign theater (and no "-0.00%"). */
export function signedPct(value: number, digits: number): string {
  const s = value.toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${value > 0 ? '+' : ''}${s}%`;
}
