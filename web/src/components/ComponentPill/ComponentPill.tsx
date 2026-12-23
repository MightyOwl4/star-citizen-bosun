/**
 * Component pill (feature 027): the type glyph in a circle, the
 * quality beside it ("780", or "def" for a stock part), wrapped in an
 * outer border of the same hue but subdued — "this belongs to that".
 * State is colour: stock quiet, changed lit, stash parts banded by
 * quality so q500 / q700 / q900+ tell apart across a whole fleet.
 * The same widget on the fleet cards and the ship page rows.
 */
import { ComponentIcon, KIND_LABEL, type ComponentKind } from '@/components/ComponentIcon/ComponentIcon';
import type { EquipSource } from '@/lib/loadout';
import styles from './ComponentPill.module.scss';

export type QualityBand = 'low' | 'mid' | 'high';

/** < 700 low · 700–899 mid · 900+ high */
export function qualityBand(quality: number): QualityBand {
  if (quality >= 900) return 'high';
  if (quality >= 700) return 'mid';
  return 'low';
}

export function ComponentPill({
  kind,
  source,
  quality,
  name,
  tally,
}: {
  kind: ComponentKind;
  source: EquipSource | 'empty';
  quality: number | null;
  name: string;
  /** several slots of one kind told as one pill (067, ore pods on the
   * fleet cards): the ring fills with how many are replaced, not with
   * a quality — a pod is either the factory one or a crafted one */
  tally?: { done: number; of: number };
}) {
  if (tally) {
    const all = tally.done >= tally.of;
    return (
      <span
        className={`${styles.pill} ${tally.done === 0 ? styles.stock : all ? styles.band_high : styles.band_mid}`}
        title={`${KIND_LABEL[kind]}s · ${name} · ${tally.done} of ${tally.of} replaced`}
      >
        <ComponentIcon
          kind={kind}
          size="100%"
          ring
          progress={tally.of > 0 ? tally.done / tally.of : 0}
          className={styles.circle}
        />
        <span className={styles.q}>{tally.done}/{tally.of}</span>
      </span>
    );
  }
  // loose library parts and unranked loot are baseline gear — that IS
  // q500, not an unknown (user, 2026-08-24); stock/empty stay wordy
  const q = quality ?? (source === 'stock' || source === 'empty' ? null : 500);
  // exactly 500 is the baseline — the number is signal enough, no
  // band colour (user, 2026-08-24: 500 vs 800 read too alike)
  const band = q !== null && q !== 500 ? qualityBand(q) : null;
  const state =
    source === 'stock'
      ? styles.stock
      : source === 'empty'
        ? styles.empty
        : band
          ? styles[`band_${band}`]
          : styles.plain;
  // the ring doubles as a gauge over the CRAFTED range: 500 is the
  // floor (empty ring — sub-500 gear practically doesn't exist), 1000
  // closes the circle. So progression 500→1000 uses the full sweep.
  const progress = q === null ? 0 : Math.max(0, q - 500) / 500;
  // just the essentials: kind · item · provenance (the hardpoint id
  // was noise — nobody thinks in `hardpoint_power_plant_s2`)
  const title = [
    KIND_LABEL[kind],
    name,
    source === 'stock'
      ? 'stock'
      : source === 'loose'
        ? 'loose (from the game library)'
        : source === 'stash'
          ? 'from your stash'
          : 'empty',
    q !== null ? `q${q}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const tag = source === 'stock' ? 'def' : source === 'empty' ? '—' : String(q);
  return (
    <span className={`${styles.pill} ${state}`} title={title}>
      <ComponentIcon kind={kind} size="100%" ring progress={progress} className={styles.circle} />
      <span className={styles.q}>{tag}</span>
    </span>
  );
}
