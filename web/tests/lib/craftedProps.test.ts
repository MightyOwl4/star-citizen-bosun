import { craftedProps } from '@/lib/craftedProps';
import type { BlueprintRow, SlotModifierRow } from '@/types/crafting';

const bp = { uuid: 'bp-1', output_item_uuid: 'item-1' } as BlueprintRow;
const seg = (over: Partial<SlotModifierRow>): SlotModifierRow => ({
  blueprint_uuid: 'bp-1',
  slot_ordinal: 0,
  ordinal: 0,
  property_key: 'shield_maxhealth',
  start_quality: 0,
  end_quality: 1000,
  modifier_at_start: 0.9,
  modifier_at_end: 1.1,
  ...over,
});
const names = new Map([
  ['shield_maxhealth', 'Max. Shield Strength'],
  ['health_maxhealth', 'Integrity'],
  ['itemresource_powergeneration', 'Power Pips'],
]);

it('evaluates multiplier props at the flat quality, in priority order', () => {
  const mods = [
    seg({ property_key: 'health_maxhealth', slot_ordinal: 1, modifier_at_start: 0.8, modifier_at_end: 1.2 }),
    seg({}),
  ];
  const props = craftedProps('item-1', 'Shield', 750, undefined, [bp], mods, names);
  // shield strength is the Shield primary — it leads despite mod order
  expect(props.map((p) => [p.name, p.tier, p.value])).toEqual([
    ['Max. Shield Strength', 'primary', '+5.0%'],
    ['Integrity', 'secondary', '+10.0%'],
  ]);
});

it('additive pips speak pips and per-slot deltas add; the slot mix wins over the average', () => {
  const mods = [
    seg({ property_key: 'itemresource_powergeneration', slot_ordinal: 1, start_quality: 900, end_quality: 1000, modifier_at_start: 2, modifier_at_end: 2 }),
    seg({ property_key: 'itemresource_powergeneration', slot_ordinal: 1, ordinal: 1, start_quality: 500, end_quality: 699, modifier_at_start: 0, modifier_at_end: 0 }),
    seg({ property_key: 'itemresource_powergeneration', slot_ordinal: 2, start_quality: 500, end_quality: 699, modifier_at_start: 0, modifier_at_end: 0 }),
    seg({ property_key: 'itemresource_powergeneration', slot_ordinal: 2, ordinal: 1, start_quality: 700, end_quality: 899, modifier_at_start: 1, modifier_at_end: 1 }),
  ];
  // flat average 600 would say +0 pips twice; the recorded mix says 950 + 800
  const mix = new Map([[1, 950], [2, 800]]);
  const props = craftedProps('item-1', 'PowerPlant', 600, mix, [bp], mods, names);
  expect(props).toHaveLength(1);
  expect(props[0].value).toBe('+3 pips');
});

it('returns nothing without a blueprint or any quality', () => {
  expect(craftedProps('other', 'Shield', 750, undefined, [bp], [seg({})], names)).toEqual([]);
  expect(craftedProps('item-1', 'Shield', null, undefined, [bp], [seg({})], names)).toEqual([]);
});
