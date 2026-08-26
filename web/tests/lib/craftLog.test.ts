import { craftIngredients, mixAverage, refundsFor, withPatchBreaks } from '@/lib/craftLog';
import type { MaterialRow, SlotOptionRow } from '@/types/crafting';

const BP = 'bp-1';
const opt = (p: Partial<SlotOptionRow>): SlotOptionRow => ({
  blueprint_uuid: BP, slot_ordinal: 0, ordinal: 0, kind: 'resource',
  material_uuid: null, item_uuid: null, quantity: 1, min_quality: null, ...p,
});
const mat = (uuid: string, name: string, unit: 'scu' | 'count' = 'scu'): MaterialRow =>
  ({ uuid, name, unit, kind: 'refined' } as unknown as MaterialRow);
const materials = new Map([
  ['iron', mat('iron', 'Iron')],
  ['stileron', mat('stileron', 'Stileron')],
  ['hadanite', mat('hadanite', 'Hadanite', 'count')],
]);
const options = [
  opt({ slot_ordinal: 0, ordinal: 0, material_uuid: 'iron', quantity: 0.56 }),
  // slot 1 offers two gems — the recorded choice wins
  opt({ slot_ordinal: 1, ordinal: 0, material_uuid: 'stileron', quantity: 2 }),
  opt({ slot_ordinal: 1, ordinal: 1, material_uuid: 'hadanite', quantity: 3 }),
];

it('derives the consumed materials from the recipe at the recorded qualities', () => {
  const lines = craftIngredients(
    { blueprint_uuid: BP, quality: 907, slots: [{ ordinal: 0, quality: 850 }, { ordinal: 1, quality: 972, material_uuid: 'hadanite' }] },
    options,
    materials,
  );
  expect(lines).toEqual([
    { ordinal: 0, subjectUuid: 'iron', name: 'Iron', quality: 850, quantity: 0.56, unit: 'scu' },
    { ordinal: 1, subjectUuid: 'hadanite', name: 'Hadanite', quality: 972, quantity: 3, unit: 'count' },
  ]);
  // no recorded choice → the slot's first option
  const first = craftIngredients({ blueprint_uuid: BP, quality: 900, slots: [{ ordinal: 1, quality: 900 }] }, options, materials);
  expect(first[0].subjectUuid).toBe('stileron');
  // a slot the recipe no longer has is skipped, never invented
  expect(craftIngredients({ blueprint_uuid: BP, quality: 900, slots: [{ ordinal: 9, quality: 900 }] }, options, materials)).toEqual([]);
});

it('refunds are the material lines in the RPC shape', () => {
  const lines = craftIngredients(
    { blueprint_uuid: BP, quality: 907, slots: [{ ordinal: 0, quality: 850 }] },
    options,
    materials,
  );
  expect(refundsFor(lines, materials)).toEqual([
    { materialUuid: 'iron', quality: 850, quantity: 0.56, unit: 'scu' },
  ]);
});

it('mix average and patch breaks', () => {
  expect(mixAverage([{ ordinal: 0, quality: 900 }, { ordinal: 1, quality: 951 }])).toBe(926);
  expect(mixAverage([])).toBeNull();
  const rows = [
    { recorded_build: '4.10' },
    { recorded_build: '4.10.0-LIVE.1' },
    { recorded_build: '4.9.0-LIVE.12232306' },
    { recorded_build: null },
  ];
  expect(withPatchBreaks(rows).map((r) => r.patchBreak)).toEqual(['4.10', null, '4.9', '(unknown)']);
  // one patch only → no separators at all
  expect(withPatchBreaks(rows.slice(0, 2)).map((r) => r.patchBreak)).toEqual([null, null]);
});
