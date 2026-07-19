/**
 * Curated quality-tier constants (canonical vocabulary:
 * shared/vocab/quality-tiers.json) — a POLYFILL for materials the wiki
 * carries no deposit data for (orphan harvestables like Sadaryx have
 * real in-game tiers the sync can't see). Synced tiers always win;
 * these apply only when the synced table has nothing for the material.
 */
import vocab from '../../../shared/vocab/quality-tiers.json';
import { baseMaterialName } from '@/lib/elementCodes';

const TIERS: Record<string, number[]> = vocab.tiers;

/** T0→T7 constants for a material name, or null when uncurated. */
export function curatedQualityTiers(name: string): number[] | null {
  return TIERS[baseMaterialName(name)] ?? null;
}
