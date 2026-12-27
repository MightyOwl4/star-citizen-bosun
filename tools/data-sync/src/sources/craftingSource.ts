/**
 * Where crafting comes from (073). One interface, one implementation
 * per source; the writer (`applyCrafting`) sees only `CraftingData` and
 * never knows which source filled it.
 *
 *   scmdb  the game's files as SCMDB extracts them: every blueprint,
 *          its slots and quality curves, the reward pools. Out within
 *          hours of a patch. The source in normal running.
 *   wiki   the SC Wiki API's blueprint list: ingredients and dismantle
 *          returns, no slots, no curves, no pools. A week or so behind
 *          a patch. The emergency setting, for the day SCMDB closes or
 *          the game's files can no longer be read.
 */
import type { Channel } from '../db.ts';
import type { EdgeRow, ItemStatRow } from '../normalize.ts';

export type CraftingSourceName = 'scmdb' | 'wiki';

/** The `source` written on rows a crafting source adds itself. */
export const ROW_SOURCE: Record<CraftingSourceName, string> = {
  scmdb: 'scmdb',
  wiki: 'sc-wiki-api',
};

export interface CraftingOption {
  kind: 'resource' | 'item';
  /** the source's display name, resolved against the Catalog */
  name: string | null;
  quantity: number;
  minQuality: number | null;
}

export interface CraftingModifier {
  propertyKey: string | null;
  startQuality: number | null;
  endQuality: number | null;
  modifierAtStart: number | null;
  modifierAtEnd: number | null;
}

export interface CraftingSlot {
  name: string | null;
  options: CraftingOption[];
  modifiers: CraftingModifier[];
}

export interface CraftingBlueprint {
  uuid: string;
  key: string | null;
  productItemUuid: string | null;
  productName: string | null;
  craftTimeSeconds: number | null;
  type: string | null;
  subtype: string | null;
  /** null = the source does not say */
  isAvailableByDefault: boolean | null;
  unlockingMissionsCount: number | null;
  /** null = the source has no slots (the wiki) */
  slots: CraftingSlot[] | null;
  /** given by a source that lists ingredients itself (the wiki);
   * otherwise they are derived from the slots */
  ingredients: Array<Omit<EdgeRow, 'blueprint_uuid'>> | null;
  dismantleReturns: Array<Omit<EdgeRow, 'blueprint_uuid'>> | null;
}

/** A product the source can describe, for one the Catalog lacks. */
export interface CraftingItem {
  uuid: string;
  name: string | null;
  type: string | null;
  subType: string | null;
  size: number | null;
  stats: Array<Omit<ItemStatRow, 'item_uuid'>>;
}

export interface CraftingPool {
  name: string;
  /** the source's own grouping: mission pools, an event, Wikelo */
  source: string | null;
  /** a current mission points at this pool */
  current: boolean;
  blueprintUuids: string[];
}

export interface CraftingData {
  source: CraftingSourceName;
  /** the game build this data describes */
  build: string;
  blueprints: CraftingBlueprint[];
  /** false = the source has no slots: slots, curves and the property
   * vocabulary already in the Catalog are left as they are */
  hasSlots: boolean;
  properties: Array<{ key: string; name: string | null; unit: string | null; category: string | null }>;
  dismantle: { efficiency: number | null; timeSeconds: number | null; blacklist: string[] } | null;
  items: CraftingItem[];
  /** null = the source cannot say where blueprints come from (now):
   * what the Catalog already knows of that is left as it is */
  pools: CraftingPool[] | null;
}

export interface CraftingSource {
  readonly name: CraftingSourceName;
  /** null = this source cannot be read now; the next one is tried */
  read(channel: Channel): Promise<CraftingData | null>;
}

/**
 * The order sources are tried in, from `CRAFTING_SOURCES` (default
 * `scmdb,wiki`). `wiki` alone is the emergency setting.
 */
export function craftingSourceOrder(env = process.env.CRAFTING_SOURCES): CraftingSourceName[] {
  const names = (env ?? 'scmdb,wiki')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== '');
  const order: CraftingSourceName[] = [];
  for (const n of names) {
    if (n !== 'scmdb' && n !== 'wiki') {
      throw new Error(`CRAFTING_SOURCES: unknown source "${n}" (known: scmdb, wiki)`);
    }
    if (!order.includes(n)) order.push(n);
  }
  if (order.length === 0) throw new Error('CRAFTING_SOURCES names no source');
  return order;
}

/** The first source that answers wins; none answering returns null. */
export async function readCrafting(
  channel: Channel,
  sources: readonly CraftingSource[],
): Promise<CraftingData | null> {
  for (const s of sources) {
    const data = await s.read(channel);
    if (data) return data;
    console.warn(`[crafting] source ${s.name} cannot be read now`);
  }
  return null;
}
