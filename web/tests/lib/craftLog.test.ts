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

it('batches: one wish = one batch; free crafts by recipe + mix + day; totals sum per material+quality', async () => {
  const { batchCrafts, sumIngredients } = await import('@/lib/craftLog');
  const base = { blueprint_uuid: BP, item_uuid: 'coda', quality: 900, location_uuid: null, recorded_build: '4.10', deducted: true, backfilled: false };
  const rows = [
    { ...base, id: 5, wishlist_entry_id: 7, slots: [{ ordinal: 0, quality: 900 }], crafted_at: '2026-08-27T12:00:00Z' },
    { ...base, id: 4, wishlist_entry_id: null, slots: [{ ordinal: 0, quality: 900 }], crafted_at: '2026-08-27T11:00:00Z' },
    { ...base, id: 3, wishlist_entry_id: 7, slots: [{ ordinal: 0, quality: 900 }], crafted_at: '2026-08-27T10:00:00Z' },
    { ...base, id: 2, wishlist_entry_id: null, slots: [{ ordinal: 0, quality: 900 }], crafted_at: '2026-08-27T09:00:00Z' },
    { ...base, id: 1, wishlist_entry_id: null, slots: [{ ordinal: 0, quality: 950 }], crafted_at: '2026-08-27T08:00:00Z' },
  ];
  const b = batchCrafts(rows);
  expect(b.map((x) => [x.key, x.rows.map((r) => r.id)])).toEqual([
    ['entry:7', [5, 3]],
    [`free:${BP}|0:900:|2026-08-27`, [4, 2]],
    [`free:${BP}|0:950:|2026-08-27`, [1]],
  ]);
  const line = (q: number, quantity: number) => ({ ordinal: 0, subjectUuid: 'iron', name: 'Iron', quality: q, quantity, unit: 'scu' as const });
  expect(sumIngredients([[line(900, 0.5)], [line(900, 0.5)], [line(950, 0.25)]])).toEqual([line(950, 0.25), line(900, 1)]);
});
