/**
 * Crafting from the SC Wiki API (073): the emergency setting, for the
 * day SCMDB closes or the game's files can no longer be read. The wiki
 * lists blueprints with their ingredients and dismantle returns, says
 * whether one is given by default and how many missions unlock it; it
 * has no slots, no quality curves and no reward pools, so used alone
 * crafting is what it was before the workbench (004).
 */
import type { Channel } from '../db.ts';
import { fetchAllBlueprints } from '../fetch.ts';
import type { EdgeRow } from '../normalize.ts';
import type { SourceBlueprint } from '../source.ts';
import type { CraftingData, CraftingSource } from './craftingSource.ts';

type Edge = Omit<EdgeRow, 'blueprint_uuid'>;

/** The wiki's blueprint records as source-neutral crafting data. */
export function wikiToCraftingData(build: string, records: readonly SourceBlueprint[]): CraftingData {
  return {
    source: 'wiki',
    build,
    hasSlots: false,
    properties: [],
    dismantle: null,
    items: [],
    pools: null,
    blueprints: records.map((rec) => {
      const ingredients: Edge[] = [];
      for (const ing of rec.ingredients) {
        if (ing.kind === 'resource' && ing.resource_type_uuid && ing.quantity_scu !== null) {
          ingredients.push({
            ordinal: ingredients.length,
            kind: 'resource',
            material_uuid: ing.resource_type_uuid,
            item_uuid: null,
            quantity: ing.quantity_scu,
            unit: 'scu',
          });
        } else if (ing.kind === 'item' && ing.item_uuid && ing.quantity !== null) {
          ingredients.push({
            ordinal: ingredients.length,
            kind: 'item',
            material_uuid: null,
            item_uuid: ing.item_uuid,
            quantity: ing.quantity,
            unit: 'count',
          });
        }
      }
      const dismantleReturns: Edge[] = [];
      for (const ret of rec.dismantle_returns) {
        if (ret.resource_type_uuid && ret.quantity_scu !== null) {
          dismantleReturns.push({
            ordinal: dismantleReturns.length,
            kind: 'resource',
            material_uuid: ret.resource_type_uuid,
            item_uuid: null,
            quantity: ret.quantity_scu,
            unit: 'scu',
          });
        } else if (ret.item_uuid && ret.quantity !== null) {
          dismantleReturns.push({
            ordinal: dismantleReturns.length,
            kind: 'item',
            material_uuid: null,
            item_uuid: ret.item_uuid,
            quantity: ret.quantity,
            unit: 'count',
          });
        }
      }
      return {
        uuid: rec.uuid,
        key: rec.key,
        productItemUuid: rec.output_item_uuid,
        productName: rec.output.name ?? rec.output_name,
        craftTimeSeconds: rec.craft_time_seconds,
        type: null,
        subtype: null,
        isAvailableByDefault: rec.is_available_by_default,
        unlockingMissionsCount: rec.unlocking_missions_count,
        slots: null,
        ingredients,
        dismantleReturns,
      };
    }),
  };
}

/**
 * `prefetched`: a full sync has the wiki's records in hand already and
 * passes them, so the list is not pulled twice.
 */
export function wikiCraftingSource(
  prefetched?: { build: string; records: readonly SourceBlueprint[] },
): CraftingSource {
  return {
    name: 'wiki',
    async read(_channel: Channel): Promise<CraftingData | null> {
      try {
        const got = prefetched ?? (await fetchAllBlueprints());
        return wikiToCraftingData(got.build, got.records);
      } catch (e) {
        console.warn(`[crafting] the wiki's blueprint list is unavailable: ${(e as Error).message}`);
        return null;
      }
    },
  };
}
