import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { blueprintPageSchema, commodityDetailResponseSchema } from '../src/source.ts';
import { applyCommodityCatalog, normalize, type Snapshot } from '../src/normalize.ts';
import {
  extractCrafting,
  scmdbBlueprintsSchema,
  scmdbItemsSchema,
  type ScmdbCrafting,
} from '../src/scmdb.ts';

const OMNISKY_BP = '280f47b7-8434-410c-b854-380768fdccec';
const OMNISKY_ITEM = '26838ca7-418a-47d2-8429-7339ebbb8993';
const UNKNOWN_BP = 'ffffffff-0000-0000-0000-000000000000';
const UNKNOWN_ITEM = 'eeeeeeee-0000-0000-0000-000000000000';

async function fixtureSnapshot(): Promise<Snapshot> {
  const page = blueprintPageSchema.parse(
    JSON.parse(
      await readFile(new URL('../fixtures/blueprints-page1.json', import.meta.url), 'utf8'),
    ),
  );
  const snap = normalize(page.data[0].game_version, page.data);
  const ore = commodityDetailResponseSchema.parse(
    JSON.parse(
      await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
    ),
  ).data;
  applyCommodityCatalog(snap, [ore]);
  return snap;
}

export function scmdbFixture(agriciumGuid: string): ScmdbCrafting {
  return {
    blueprints: scmdbBlueprintsSchema.parse({
      version: '4.9.0-test',
      properties: {
        weapon_damage: { name: 'Damage', unit: '%+.2f %%', category: 'weapon' },
      },
      dismantle: {
        efficiency: 0.5,
        dismantleTimeSeconds: 15,
        blacklistedResources: [
          { guid: agriciumGuid },
          { guid: '00000000-0000-0000-0000-00000000dead' },
        ],
      },
      blueprints: [
        {
          guid: OMNISKY_BP,
          type: 'weapon',
          subtype: 'gun',
          tiers: [
            {
              slots: [
                {
                  name: 'Frame',
                  options: [
                    { type: 'resource', quantity: 0.36, minQuality: 100, resourceName: 'Agricium' },
                  ],
                  modifiers: [
                    {
                      startQuality: 0,
                      endQuality: 1000,
                      modifierAtStart: 0.9,
                      modifierAtEnd: 1.1,
                      propertyKey: 'weapon_damage',
                    },
                  ],
                },
                {
                  name: 'Mystery',
                  options: [
                    { type: 'resource', quantity: 1, minQuality: 0, resourceName: 'Unobtanium' },
                  ],
                  modifiers: null,
                },
              ],
            },
          ],
        },
        // unknown blueprint guid → dropped whole
        { guid: UNKNOWN_BP, type: 'armor', subtype: null, tiers: [{ slots: [] }] },
      ],
    }),
    items: scmdbItemsSchema.parse({
      version: '4.9.0-test',
      items: [
        {
          entityClass: OMNISKY_ITEM,
          name: 'Omnisky III Cannon',
          mass: 96,
          size: 1,
          combatRange: { ideal: 30, max: 50, category: 'Medium' },
          fireModesIndex: 0,
        },
        { entityClass: UNKNOWN_ITEM, mass: 1 },
      ],
      fireModesPools: [[{ name: 'Single', fireRate: 100 }]],
    }),
  };
}

describe('extractCrafting', () => {
  it('resolves slots/options/modifiers by guid and name; drops unknowns', async () => {
    const snap = await fixtureSnapshot();
    const agricium = [...snap.materials.values()].find((m) => m.name.startsWith('Agricium'))!;
    const dropped = extractCrafting(snap, scmdbFixture(agricium.uuid));

    // blueprint alignment
    expect(dropped.droppedBlueprints).toBe(1); // the unknown guid
    const bp = snap.blueprints.find((b) => b.uuid === OMNISKY_BP)!;
    expect(bp.fab_type).toBe('weapon');
    expect(bp.fab_subtype).toBe('gun');

    // slots keep their names; both slots land even when options drop
    expect(snap.blueprintSlots.filter((s) => s.blueprint_uuid === OMNISKY_BP)).toHaveLength(2);
    expect(snap.blueprintSlots[0].name).toBe('Frame');

    // Agricium resolves by base name; Unobtanium drops + counts
    expect(snap.slotOptions).toHaveLength(1);
    expect(snap.slotOptions[0].min_quality).toBe(100);
    expect(snap.materials.has(snap.slotOptions[0].material_uuid!)).toBe(true);
    expect(dropped.droppedOptions).toBe(1);

    // modifier curve carried through
    expect(snap.slotModifiers).toEqual([
      {
        blueprint_uuid: OMNISKY_BP,
        slot_ordinal: 0,
        ordinal: 0,
        property_key: 'weapon_damage',
        start_quality: 0,
        end_quality: 1000,
        modifier_at_start: 0.9,
        modifier_at_end: 1.1,
      },
    ]);
    expect(snap.craftingProperties).toEqual([
      { key: 'weapon_damage', name: 'Damage', unit: '%+.2f %%', category: 'weapon' },
    ]);

    // dismantle meta + blacklist (unknown guid dropped)
    expect(snap.craftingMeta).toEqual({
      scmdb_version: '4.9.0-test',
      dismantle_efficiency: 0.5,
      dismantle_time_seconds: 15,
      crafting_build: '4.9.0-test',
      crafting_source: 'scmdb',
    });
    expect(snap.dismantleBlacklist).toEqual([agricium.uuid]);
    expect(dropped.droppedBlacklist).toBe(1);
  });

  it('flattens item stats with resolved pools; unknown items drop', async () => {
    const snap = await fixtureSnapshot();
    const agricium = [...snap.materials.values()].find((m) => m.name.startsWith('Agricium'))!;
    const dropped = extractCrafting(snap, scmdbFixture(agricium.uuid));

    expect(dropped.droppedItemStats).toBe(1); // the unknown entityClass
    const stats = snap.itemStats.filter((s) => s.item_uuid === OMNISKY_ITEM);
    const by = new Map(stats.map((s) => [`${s.grp}|${s.key}`, s]));
    expect(by.get('base|mass')?.num).toBe(96);
    expect(by.get('base|combatRange.ideal')?.num).toBe(30);
    expect(by.get('base|combatRange.category')?.text).toBe('Medium');
    // pool resolved through fireModesIndex → fire_modes group
    expect(by.get('fire_modes|0.fireRate')?.num).toBe(100);
    expect(by.get('fire_modes|0.name')?.text).toBe('Single');
    // the index field itself is not emitted as a base stat
    expect(by.has('base|fireModesIndex')).toBe(false);
  });
});
