/**
 * Patch-roll preview (016): the pure mirror of roll_patch()'s
 * counting, so the wizard shows live counts per checklist toggle
 * before anything is committed. The DB function's returned receipt is
 * the authoritative confirmation of the same numbers.
 */
import type { HoldingRow } from '@/types/materials';

export interface PatchRollFlags {
  /** the "ores are lost" rule — default reality: true */
  deleteMaterials: boolean;
  /** gems survive by default; the pessimist's toggle */
  deleteGems: boolean;
  /** parts equipped on ships stay aboard and worn gear stays on the
   * body (4.10 reality: true); false = they land at home and the
   * ports and locker slots forget them */
  partsStayAboard: boolean;
  /** the user's ship ids and the worn kit's id — a holding located
   * there is aboard a hull or on the body (035: a worn unit's
   * location IS the worn kit) */
  aboardIds: ReadonlySet<string>;
}

export interface PatchRollPlan {
  deletedMaterials: number;
  deletedGems: number;
  /** rows absorbed into another row at home */
  merged: number;
  /** rows relocated to home */
  moved: number;
  /** rows already at home, untouched */
  staying: number;
  /** rows aboard ships or worn, left alone */
  aboardKept: number;
}

const keyOf = (h: HoldingRow): string =>
  `${h.material_uuid ?? ''}|${h.item_uuid ?? ''}|${h.quality ?? 'null'}`;

export function planPatchRoll(
  holdings: HoldingRow[],
  /** BOTH gem shapes: gem item uuids AND their commodity uuids — gem
   * stock exists as material rows (bulk-add) and item rows alike */
  gemUuids: ReadonlySet<string>,
  homeLocationUuid: string,
  flags: PatchRollFlags,
): PatchRollPlan {
  const plan: PatchRollPlan = {
    deletedMaterials: 0,
    deletedGems: 0,
    merged: 0,
    moved: 0,
    staying: 0,
    aboardKept: 0,
  };
  const isGem = (h: HoldingRow) =>
    (h.item_uuid !== null && gemUuids.has(h.item_uuid)) ||
    (h.material_uuid !== null && gemUuids.has(h.material_uuid));
  const survivors: HoldingRow[] = [];
  for (const h of holdings) {
    if (isGem(h)) {
      if (flags.deleteGems) plan.deletedGems += 1;
      else survivors.push(h);
    } else if (flags.deleteMaterials && h.material_uuid !== null) {
      plan.deletedMaterials += 1;
    } else {
      survivors.push(h);
    }
  }

  const atHome = new Set(
    survivors.filter((h) => h.location_uuid === homeLocationUuid).map(keyOf),
  );
  const away = new Map<string, number>();
  for (const h of survivors) {
    if (h.location_uuid === homeLocationUuid) {
      plan.staying += 1;
      continue;
    }
    if (flags.partsStayAboard && h.location_uuid !== null && flags.aboardIds.has(h.location_uuid)) {
      plan.aboardKept += 1;
      continue;
    }
    away.set(keyOf(h), (away.get(keyOf(h)) ?? 0) + 1);
  }
  for (const [key, count] of away) {
    if (atHome.has(key)) {
      plan.merged += count; // a home row absorbs the whole key
    } else {
      plan.moved += 1; // one row promoted…
      plan.merged += count - 1; // …siblings merge into it
    }
  }
  return plan;
}
