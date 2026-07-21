// Feature 012: plan which holdings a fabricator run consumes.
//
// Tolerate-shortfall doctrine: the ledger is cherry-picked and must
// never block a craft. Whatever is tracked gets consumed (down to
// zero); the rest is assumed untracked and surfaces as a warning.
//
// Draw order per ingredient at the fabricator location: rows matching
// the slot's configured quality first, then unspecified-quality rows.
// Other-quality stock is NEVER touched — crafting with q500 inputs
// must not silently eat a tracked q950 stash.

import type { HoldingRow } from '../types/materials';

export interface CraftIngredient {
  material_uuid: string | null;
  item_uuid: string | null;
  name: string;
  /** recipe quantity for ONE crafted unit */
  qtyPerUnit: number;
  /** the slot's configured input quality */
  quality: number;
}

export interface CraftDecrement {
  holdingId: number;
  take: number;
}

export interface CraftLine {
  name: string;
  required: number;
  /** eligible tracked stock (exact- or unspecified-quality) */
  tracked: number;
}

export interface CraftConsumptionPlan {
  decrements: CraftDecrement[];
  /** one per ingredient — the preview table */
  lines: CraftLine[];
  /** the lines whose tracked stock doesn't cover the requirement */
  shortfalls: CraftLine[];
}

export function planCraftConsumption(
  holdings: HoldingRow[],
  ingredients: CraftIngredient[],
  locationUuid: string,
  units: number,
): CraftConsumptionPlan {
  // Remaining stock per holding row — two slots drawing the same row
  // must not double-spend it.
  const remaining = new Map<number, number>();
  const decrements = new Map<number, number>();
  const lines: CraftLine[] = [];

  for (const ing of ingredients) {
    const required = ing.qtyPerUnit * units;
    const eligible = holdings
      .filter(
        (h) =>
          h.location_uuid === locationUuid &&
          (ing.material_uuid !== null
            ? h.material_uuid === ing.material_uuid
            : h.item_uuid === ing.item_uuid) &&
          (h.quality === ing.quality || h.quality === null),
      )
      // exact-quality rows before unspecified-quality rows
      .sort((a, b) => Number(a.quality === null) - Number(b.quality === null));

    let need = required;
    let tracked = 0;
    for (const h of eligible) {
      const avail = remaining.get(h.id) ?? h.quantity;
      tracked += avail;
      if (need <= 0 || avail <= 0) continue;
      const take = Math.min(avail, need);
      remaining.set(h.id, avail - take);
      decrements.set(h.id, (decrements.get(h.id) ?? 0) + take);
      need -= take;
    }
    lines.push({ name: ing.name, required, tracked });
  }

  return {
    decrements: [...decrements].map(([holdingId, take]) => ({ holdingId, take })),
    lines,
    shortfalls: lines.filter((l) => l.tracked < l.required),
  };
}
