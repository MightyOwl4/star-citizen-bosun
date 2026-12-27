/**
 * Crafting from SCMDB (073): the source in normal running. Reads the
 * crafting files and the missions file (for the reward pools) from the
 * public mirror, then the site — see `scmdb.ts` for the order and why.
 */
import type { Channel } from '../db.ts';
import { fetchScmdbCrafting, toCraftingData } from '../scmdb.ts';
import type { CraftingData, CraftingSource } from './craftingSource.ts';

export const scmdbCraftingSource: CraftingSource = {
  name: 'scmdb',
  async read(channel: Channel): Promise<CraftingData | null> {
    const scmdb = await fetchScmdbCrafting(channel === 'PTU' ? 'ptu' : 'live');
    return scmdb ? toCraftingData(scmdb) : null;
  },
};
