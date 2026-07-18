import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  blueprintPageSchema,
  commodityDetailResponseSchema,
  commodityPageSchema,
  locationPageSchema,
} from '../src/source.ts';
import {
  applyCommodityCatalog,
  enrich,
  normalize,
  normalizeLocations,
} from '../src/normalize.ts';

async function fixturePage() {
  const raw = JSON.parse(
    await readFile(new URL('../fixtures/blueprints-page1.json', import.meta.url), 'utf8'),
  );
  return blueprintPageSchema.parse(raw);
}

describe('source schema', () => {
  it('parses the real page-1 fixture', async () => {
    const page = await fixturePage();
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.meta.total).toBeGreaterThan(1000);
  });
});

describe('normalize', () => {
  it('builds a consistent snapshot from the fixture', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);

    expect(snap.blueprints.length).toBe(page.data.length);
    // Every ingredient references a stubbed material or item of the snapshot
    for (const e of snap.ingredients) {
      if (e.kind === 'resource') {
        expect(e.material_uuid && snap.materials.has(e.material_uuid)).toBe(true);
        expect(e.unit).toBe('scu');
      } else {
        expect(e.item_uuid && snap.items.has(e.item_uuid)).toBe(true);
        expect(e.unit).toBe('count');
      }
      expect(e.quantity).toBeGreaterThan(0);
    }
    // Known record: Omnisky III Cannon = 0.36 SCU Agricium + 7 Hadanite + 7 Dolivine
    const omnisky = page.data.find((b) => b.output_name === 'Omnisky III Cannon');
    if (omnisky) {
      const edges = snap.ingredients.filter((e) => e.blueprint_uuid === omnisky.uuid);
      expect(edges).toHaveLength(3);
      expect(edges.filter((e) => e.kind === 'resource')).toHaveLength(1);
      expect(edges.find((e) => e.kind === 'resource')?.quantity).toBeCloseTo(0.36);
    }
  });

  it('normalizes locations, scrubbing placeholder parents', async () => {
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/locations-page1.json', import.meta.url), 'utf8'),
    );
    const page = locationPageSchema.parse(raw);
    // source lists contain duplicates — feeding the page twice must
    // still yield unique rows
    const rows = normalizeLocations([...page.data, ...page.data]);
    expect(rows.length).toBe(new Set(page.data.map((d) => d.uuid)).size);
    for (const row of rows) {
      expect(row.name).toBeTruthy();
      expect(row.parent_name ?? '').not.toContain('UNINITIALIZED');
    }
    const aberdeen = rows.find((r) => r.name === 'Aberdeen');
    expect(aberdeen?.classification).toBe('Moon');
    expect(aberdeen?.system).toBe('Stanton System');
  });

  it('applyCommodityCatalog adds raw+refined forms with links', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const raw = JSON.parse(
      await readFile(new URL('../fixtures/commodities-page1.json', import.meta.url), 'utf8'),
    );
    const list = commodityPageSchema.parse(raw).data;
    // Detail fixtures: the real Agricium ore↔metal pair
    const ore = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(new URL('../fixtures/commodity-sample.json', import.meta.url), 'utf8'),
      ),
    ).data;
    const refined = commodityDetailResponseSchema.parse(
      JSON.parse(
        await readFile(
          new URL('../fixtures/commodity-refined-sample.json', import.meta.url),
          'utf8',
        ),
      ),
    ).data;
    applyCommodityCatalog(snap, [...list, refined, ore]);

    const oreRow = snap.materials.get(ore.uuid)!;
    expect(oreRow.kind).toBe('raw_resource');
    expect(oreRow.tier).toBe('uncommon');
    expect(oreRow.refines_to_uuid).toBe(refined.uuid);
    const refinedRow = snap.materials.get(refined.uuid)!;
    expect(refinedRow.kind).toBe('refined'); // has raw_versions
    // Every catalog entry landed; all materials measured in SCU
    for (const c of list) expect(snap.materials.has(c.uuid)).toBe(true);
    for (const m of snap.materials.values()) expect(m.unit).toBe('scu');
    // List-page mineables classify as raw resources
    for (const c of list.filter((x) => x.is_mineable)) {
      expect(snap.materials.get(c.uuid)!.kind).toBe('raw_resource');
    }
  });

  it('enrich layers item details onto stubs', async () => {
    const page = await fixturePage();
    const snap = normalize(page.data[0].game_version, page.data);
    const someItem = [...snap.items.keys()][0];
    enrich(
      snap,
      new Map([
        [
          someItem,
          {
            uuid: someItem,
            name: 'X',
            class_name: 'cls',
            type: null,
            sub_type: null,
            rarity: 'Rare',
            images: [{ original_url: 'http://o', thumbnail_url: 'http://t' }],
          },
        ],
      ]),
    );
    const row = snap.items.get(someItem)!;
    expect(row.rarity).toBe('Rare');
    expect(row.image_url).toBe('http://t');
  });
});
