import { expect, it } from 'vitest';
import {
  bestRank, buildUses, coverage, isActiveQuery, matchUses, summarize,
  type CraftStock, type UseQuery,
} from '@/lib/craftUses';
import type { BlueprintRow, ItemRow, SlotModifierRow, SlotOptionRow } from '@/types/crafting';

const BORASE = 'm-borase';
const STILERON = 'm-stileron';
const COPPER = 'm-copper';
const GEM_ITEM = 'i-gem';
const GEM = 'm-gem';

const item = (uuid: string, type: string, commodity: string | null = null) =>
  ({ uuid, name: uuid, type, commodity_uuid: commodity }) as unknown as ItemRow;
const bp = (uuid: string, out: string) =>
  ({ uuid, output_item_uuid: out }) as unknown as BlueprintRow;
const opt = (
  b: string, slot: number, material: string | null, quantity: number,
  over: Partial<SlotOptionRow> = {},
): SlotOptionRow => ({
  blueprint_uuid: b, slot_ordinal: slot, ordinal: 0, kind: 'resource',
  material_uuid: material, item_uuid: null, quantity, min_quality: null, ...over,
});
// two rows per slot, as in the data: one per quality band
const mods = (b: string, slot: number, ...keys: string[]): SlotModifierRow[] =>
  keys.flatMap((property_key) =>
    [0, 1].map((ordinal) => ({
      blueprint_uuid: b, slot_ordinal: slot, ordinal, property_key,
      start_quality: null, end_quality: null, modifier_at_start: null, modifier_at_end: null,
    })),
  );

// a cooler with a Borase impeller, a cooler with a Borase shell, a
// shield with a Borase shell, and a shield whose one slot moves both
const items = [
  item('o-cool-a', 'Cooler'), item('o-cool-b', 'Cooler'),
  item('o-shield', 'Shield'), item('o-shield-2', 'Shield'),
  item(GEM_ITEM, 'Misc', GEM),
];
const blueprints = [
  bp('cool-a', 'o-cool-a'), bp('cool-b', 'o-cool-b'),
  bp('shield', 'o-shield'), bp('shield-2', 'o-shield-2'),
];
const options = [
  opt('cool-a', 0, COPPER, 1), opt('cool-a', 1, BORASE, 0.3),
  opt('cool-b', 0, BORASE, 0.5), opt('cool-b', 1, COPPER, 1),
  opt('shield', 0, BORASE, 0.4), opt('shield', 1, STILERON, 0.5),
  opt('shield-2', 0, STILERON, 1),
  opt('shield-2', 1, null, 2, { kind: 'item', item_uuid: GEM_ITEM }),
];
const modifiers = [
  ...mods('cool-a', 0, 'health_maxhealth'), ...mods('cool-a', 1, 'itemresource_coolantgeneration'),
  ...mods('cool-b', 0, 'health_maxhealth'), ...mods('cool-b', 1, 'itemresource_coolantgeneration'),
  ...mods('shield', 0, 'health_maxhealth'), ...mods('shield', 1, 'shield_maxhealth'),
  ...mods('shield-2', 0, 'health_maxhealth', 'shield_maxhealth'),
];
const uses = buildUses(blueprints, items, options, modifiers);
const all = [...uses.values()].flat();
const q = (over: Partial<UseQuery> = {}): UseQuery => ({
  subjects: null, rank: 'any', include: new Set(), exclude: new Set(), ...over,
});

it('a use is a slot option: its properties once each, ranked for the output type', () => {
  const impeller = uses.get('cool-a')!.find((u) => u.subjectUuid === BORASE)!;
  expect(impeller.props).toEqual([{ key: 'itemresource_coolantgeneration', tier: 'primary' }]);
  expect(impeller.rank).toBe('primary');
  // Integrity is tertiary on a cooler, secondary on a shield
  expect(uses.get('cool-b')!.find((u) => u.subjectUuid === BORASE)!.rank).toBe('tertiary');
  expect(uses.get('shield')!.find((u) => u.subjectUuid === BORASE)!.rank).toBe('secondary');
  // a slot moving two properties takes its best rank, best first
  const both = uses.get('shield-2')!.find((u) => u.subjectUuid === STILERON)!;
  expect(both.props.map((p) => p.key)).toEqual(['shield_maxhealth', 'health_maxhealth']);
  expect(both.rank).toBe('primary');
});

it('a gem item is searched as its commodity', () => {
  expect(uses.get('shield-2')!.some((u) => u.subjectUuid === GEM && u.kind === 'item')).toBe(true);
});

it('filters judge the matched use, not the recipe', () => {
  const borase = q({ subjects: new Set([BORASE]) });
  expect(matchUses(all, borase).map((u) => u.bpUuid).sort()).toEqual(['cool-a', 'cool-b', 'shield']);
  // cool-b moves Coolant Rating too — but not through its Borase
  const coolant = q({ subjects: new Set([BORASE]), include: new Set(['itemresource_coolantgeneration']) });
  expect(matchUses(all, coolant).map((u) => u.bpUuid)).toEqual(['cool-a']);
  expect(matchUses(all, q({ subjects: new Set([BORASE]), rank: 'primary' })).map((u) => u.bpUuid)).toEqual(['cool-a']);
  expect(matchUses(all, q({ subjects: new Set([BORASE]), rank: 'secondary' })).map((u) => u.bpUuid)).toEqual(['shield']);
});

it('"not Integrity" drops Integrity-only uses and keeps a slot that moves more', () => {
  const notIntegrity = q({ exclude: new Set(['health_maxhealth']) });
  expect(matchUses(all, { ...notIntegrity, subjects: new Set([BORASE]) }).map((u) => u.bpUuid)).toEqual(['cool-a']);
  expect(matchUses(all, { ...notIntegrity, subjects: new Set([STILERON]) }).map((u) => u.bpUuid).sort())
    .toEqual(['shield', 'shield-2']);
  // a slot that moves nothing has nothing to exclude
  expect(matchUses(all, { ...notIntegrity, subjects: new Set([GEM]) })).toHaveLength(1);
  // exclude wins over include
  const clash = q({ include: new Set(['health_maxhealth']), exclude: new Set(['health_maxhealth']) });
  expect(matchUses(all, clash).map((u) => u.bpUuid)).toEqual(['shield-2']);
});

it('an empty form is not a query; without subjects a property searches every material', () => {
  expect(isActiveQuery(q())).toBe(false);
  const pips = q({ include: new Set(['shield_maxhealth']) });
  expect(isActiveQuery(pips)).toBe(true);
  expect(matchUses(all, pips).map((u) => u.bpUuid).sort()).toEqual(['shield', 'shield-2']);
  expect(bestRank(matchUses(all, q({ subjects: new Set([BORASE]) })))).toBe('primary');
  expect(bestRank([])).toBeNull();
});

it('the summary: recipes per subject, then per property, best rank first', () => {
  const s = summarize(matchUses(all, q({ subjects: new Set([BORASE, STILERON]) })));
  expect(s.map((x) => [x.subjectUuid, x.recipes])).toEqual([[BORASE, 3], [STILERON, 2]]);
  expect(s[0].props).toEqual([
    { key: 'itemresource_coolantgeneration', tier: 'primary', recipes: 1 },
    // secondary on the shield, tertiary on the cooler: the best is shown
    { key: 'health_maxhealth', tier: 'secondary', recipes: 2 },
  ]);
});

const stock = (rows: Array<[string, number, number | null]>): CraftStock => {
  const m = new Map<string, Array<{ quality: number | null; quantity: number }>>();
  for (const [uuid, quantity, quality] of rows) {
    m.set(uuid, [...(m.get(uuid) ?? []), { quality, quantity }]);
  }
  return m;
};

it('coverage counts the slots a stock fills; the craft count is the scarcest slot', () => {
  const shield = uses.get('shield')!;
  expect(coverage(shield, stock([[BORASE, 2, 500]]))).toEqual({ covered: 1, total: 2, crafts: null });
  expect(coverage(shield, stock([[BORASE, 2, 500], [STILERON, 1.6, 500]])))
    .toEqual({ covered: 2, total: 2, crafts: 3 });
  // below the slot's quantity is not covered
  expect(coverage(shield, stock([[BORASE, 0.39, 500], [STILERON, 5, 500]])).covered).toBe(1);
  expect(coverage([], stock([]))).toEqual({ covered: 0, total: 0, crafts: null });
});

it('coverage respects a minimum quality and adds up qualities above it', () => {
  const u = buildUses([bp('b', 'o-cool-a')], items, [opt('b', 0, BORASE, 1, { min_quality: 600 })], []).get('b')!;
  expect(coverage(u, stock([[BORASE, 5, 400]])).covered).toBe(0);
  expect(coverage(u, stock([[BORASE, 5, 400], [BORASE, 1.5, 600], [BORASE, 1, 900]])).crafts).toBe(2);
});

it('one material in two slots is shared, and alternatives pick the deeper stock', () => {
  const twice = buildUses(
    [bp('b', 'o-shield')], items,
    [opt('b', 0, STILERON, 1), opt('b', 1, STILERON, 0.5)], [],
  ).get('b')!;
  expect(coverage(twice, stock([[STILERON, 3, 500]])).crafts).toBe(2);
  // each slot fits alone, both together do not
  expect(coverage(twice, stock([[STILERON, 1.2, 500]]))).toEqual({ covered: 1, total: 2, crafts: null });
  const alt = buildUses(
    [bp('b', 'o-shield')], items,
    [opt('b', 0, COPPER, 1), opt('b', 0, BORASE, 1, { ordinal: 1 })], [],
  ).get('b')!;
  expect(coverage(alt, stock([[COPPER, 1, 500], [BORASE, 4, 500]])).crafts).toBe(4);
});
