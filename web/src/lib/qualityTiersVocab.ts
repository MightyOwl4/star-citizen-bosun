/**
 * Curated quality-tier constants (canonical vocabulary:
 * shared/vocab/quality-tiers.json) — a POLYFILL for materials the wiki
 * carries no deposit data for (orphan harvestables like Sadaryx have
 * real in-game tiers the sync can't see). Synced tiers always win;
 * these apply only when the synced table has nothing for the material.
 */
import vocab from '../../../shared/vocab/quality-tiers.json';
import { baseMaterialName } from '@/lib/elementCodes';

const TIERS: Record<string, (number | null)[]> = vocab.tiers;

export interface CuratedTier {
  /** tier index T0–T7 — holds even when earlier tiers are unobserved */
  index: number;
  value: number;
}

/**
 * Known tier constants for a material name, or null when uncurated.
 * A null vocab slot is an unobserved tier (Carinite's T0) — dropped
 * here so consumers only ever see real values, at honest indices.
 */
export function curatedQualityTiers(name: string): CuratedTier[] | null {
  const ladder = TIERS[baseMaterialName(name)];
  if (!ladder) return null;
  return ladder.flatMap((value, index) => (value === null ? [] : [{ index, value }]));
}
