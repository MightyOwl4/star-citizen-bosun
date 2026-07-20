/**
 * Preset quality math (011): the card's headline number and the
 * linked-preset dirty check. Pure — UI-free.
 */
import type { CraftPreset, PresetValue } from '@/lib/api/presets';

export type PresetMode = 'precise' | 'range';

/**
 * The item's average quality: plain mean of all slot qualities (user
 * call 2026-07-20). Range values average min and max independently;
 * a precise value counts as both its own min and max.
 */
export function averageQuality(vals: ReadonlyArray<PresetValue>): { min: number; max: number } | null {
  if (vals.length === 0) return null;
  const lo = vals.reduce((a, v) => a + v.min, 0) / vals.length;
  const hi = vals.reduce((a, v) => a + (v.max ?? v.min), 0) / vals.length;
  return { min: Math.round(lo), max: Math.round(hi) };
}

/** "q652" for a collapsed range, "q600–740" otherwise. */
export function formatQualityRange(r: { min: number; max: number }): string {
  return r.min === r.max ? `q${r.min}` : `q${r.min}–${r.max}`;
}

/**
 * Does the configurator state still match the linked preset? Current
 * values carry max = min while in precise mode.
 */
export function matchesPreset(
  mode: PresetMode,
  current: ReadonlyArray<[number, { min: number; max: number }]>,
  preset: Pick<CraftPreset, 'mode' | 'values'>,
): boolean {
  if (mode !== preset.mode) return false;
  if (current.length !== preset.values.size) return false;
  for (const [ordinal, c] of current) {
    const p = preset.values.get(ordinal);
    if (!p) return false;
    if (p.min !== c.min) return false;
    if (mode === 'range' && (p.max ?? p.min) !== c.max) return false;
  }
  return true;
}
