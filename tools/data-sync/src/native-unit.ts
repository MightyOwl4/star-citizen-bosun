/**
 * Native unit (feature 064) — the unit a good is counted in when a
 * player holds it: SCU or piece. One answer per good, decided here,
 * written to market_native_units by the market sync and read from
 * there by everyone else.
 *
 * - A mineable that goes through the refinery — the ore and what it
 *   refines to — travels in boxes: SCU.
 * - Every other graded material (the gems) is a piece good; the
 *   orphan ores with no refined form (Jaclium, Saldynium) included.
 * - Flat commodities keep 023's rule: hand-gathered or on the curated
 *   list is a piece good, the rest is SCU cargo.
 * - Every Stash item is a piece good (ITEM_NATIVE_UNIT; items are not
 *   rows of the table until item listings exist).
 */

export type NativeUnit = 'scu' | 'piece';
export type NativeUnitRule = 'refinery' | 'gem' | 'harvest' | 'curated' | 'cargo';

export const ITEM_NATIVE_UNIT: NativeUnit = 'piece';

export interface UnitMaterial {
  uuid: string;
  name: string;
  kind: string;
  category: string | null;
  refines_to_uuid: string | null;
  has_harvestables: boolean;
}

export interface NativeUnitRow {
  commodity_uuid: string;
  unit: NativeUnit;
  rule: NativeUnitRule;
}

/** "Carinite (Pure) (Mineral)" → "Carinite (Pure)"; "Ranta Dung (Organic)" → "Ranta Dung" */
export function baseName(name: string): string {
  return name.replace(/\s*\([^()]*\)\s*$/, '').trim();
}

/**
 * The graded materials that never see a refinery: hand- and
 * vehicle-mined gems (category Mineral) and the orphan ores. The
 * source's refinery by-products ("Inert Materials", "Mixed Mining")
 * ride the Mineral category with kind 'unknown' and are cargo.
 */
function isGem(m: UnitMaterial): boolean {
  if (m.kind !== 'raw_resource') return false;
  return m.category === 'Mineral' || m.category === 'Ore' || m.category === 'Raw_Minerals';
}

export function nativeUnits(
  materials: UnitMaterial[],
  curatedPieces: string[],
): Map<string, NativeUnitRow> {
  const refineTargets = new Set<string>();
  for (const m of materials) if (m.refines_to_uuid) refineTargets.add(m.refines_to_uuid);
  const curated = new Set(curatedPieces.map((s) => s.toLowerCase()));
  const out = new Map<string, NativeUnitRow>();
  for (const m of materials) {
    let unit: NativeUnit;
    let rule: NativeUnitRule;
    if (m.refines_to_uuid !== null || refineTargets.has(m.uuid)) {
      [unit, rule] = ['scu', 'refinery'];
    } else if (isGem(m)) {
      [unit, rule] = ['piece', 'gem'];
    } else if (m.has_harvestables) {
      [unit, rule] = ['piece', 'harvest'];
    } else if (curated.has(baseName(m.name).toLowerCase())) {
      [unit, rule] = ['piece', 'curated'];
    } else {
      [unit, rule] = ['scu', 'cargo'];
    }
    out.set(m.uuid, { commodity_uuid: m.uuid, unit, rule });
  }
  return out;
}
