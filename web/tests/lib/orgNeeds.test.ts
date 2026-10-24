import type { OrgPledgeRow, OrgWishlistRow } from '@/lib/api/orgs';
import { orgEntryNeeds } from '@/lib/orgNeeds';
import type { BlueprintRow, ItemRow, MaterialRow, SlotOptionRow, SlotRow } from '@/types/crafting';
import type { StopsFor } from '@/lib/wishlistResolve';

const BP = 'bbbbbbbb-0000-4000-8000-0000000000bb';
const OUT = 'cccccccc-0000-4000-8000-0000000000cc';
const IRON = '11111111-1111-4111-8111-111111111111';

const blueprint = { uuid: BP, output_item_uuid: OUT } as BlueprintRow;
const slot = { blueprint_uuid: BP, ordinal: 0, name: 'Metal' } as SlotRow;
const option = {
  blueprint_uuid: BP,
  slot_ordinal: 0,
  ordinal: 0,
  kind: 'resource',
  material_uuid: IRON,
  item_uuid: null,
  quantity: 2,
  min_quality: 300,
} as SlotOptionRow;
const item = { uuid: OUT, name: 'Deadbolt', commodity_uuid: null } as ItemRow;
const material = { uuid: IRON, name: 'Iron' } as MaterialRow;
const stopsFor: StopsFor = () => ({ stops: [100, 300, 500, 700], t3: 500 });

const entry = (partial: Partial<OrgWishlistRow> = {}): OrgWishlistRow => ({
  id: 1,
  org_id: 10,
  blueprint_uuid: BP,
  count: 3,
  tier: 1,
  lead_user_id: null,
  position: 0,
  created_at: '',
  ...partial,
});

const pledge = (qty: number | string, status: OrgPledgeRow['status']): OrgPledgeRow => ({
  id: 1,
  entry_id: 1,
  org_id: 10,
  user_id: 'u',
  subject_uuid: IRON,
  quality: 500,
  quantity: qty,
  unit: 'scu',
  status,
  pledged_at: '',
  handed_over_at: null,
  confirmed_at: null,
});

it('derives required = qty/craft × count, and names the subject', () => {
  const needs = orgEntryNeeds([entry()], [], [blueprint], [slot], [option], [item], [material], stopsFor);
  expect(needs).toHaveLength(1);
  expect(needs[0].outputName).toBe('Deadbolt');
  expect(needs[0].lines).toEqual([
    expect.objectContaining({
      subjectUuid: IRON,
      name: 'Iron',
      required: 6,
      unit: 'scu',
      minQuality: 500,
      remaining: 6,
    }),
  ]);
});

it('every pledge status feeds the remaining — a delivered box still counts', () => {
  const needs = orgEntryNeeds(
    [entry()],
    [pledge(1.5, 'pledged'), pledge('0.682', 'confirmed')],
    [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  expect(needs[0].lines[0].remaining).toBe(3.818);
});

it('over-pledging never goes negative', () => {
  const needs = orgEntryNeeds(
    [entry({ count: 1 })],
    [pledge(99, 'pledged')],
    [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  expect(needs[0].lines[0].remaining).toBe(0);
});
