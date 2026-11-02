import type { OrgPledgeRow, OrgWishlistRow } from '@/lib/api/orgs';
import { orgEntryNeeds, orgWishlistCards } from '@/lib/orgNeeds';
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
  preset_name: null,
  preset_mode: null,
  preset_values: null,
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

// ---- 00073 preset snapshots + pledges-as-stock (the card widget)

const rangeEntry = () =>
  entry({
    preset_name: 'shop grade',
    preset_mode: 'range',
    preset_values: [{ ordinal: 0, min: 300, max: 700 }],
  });

it('a range snapshot widens the slot to [min, max] and names the chip', () => {
  const cards = orgWishlistCards(
    [rangeEntry()], [], [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  expect(cards).toHaveLength(1);
  expect(cards[0].mode).toBe('range');
  expect(cards[0].presetName).toBe('shop grade');
  const def = cards[0].alloc.slots[0];
  expect(def.min).toBe(300);
  expect(def.max).toBe(700);
  // ranged entries carry the click ladder
  expect(cards[0].allocation.clicks).not.toBeNull();
  expect(cards[0].lines[0]).toEqual(
    expect.objectContaining({ minQuality: 300, maxQuality: 700 }),
  );
});

it('pledges reserve as stock: quality fills the ladder up to its tier', () => {
  const cards = orgWishlistCards(
    [rangeEntry()],
    [pledge(6, 'pledged')], // q500, covers required 6 entirely
    [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  const s = cards[0].allocation.slots[0];
  expect(s.reservedTotal).toBe(6);
  expect(s.missing).toBe(0);
  // usable toward q500 = all of it; toward q700 = none
  const reservedQs = s.reserved.map((r) => r.quality);
  expect(reservedQs).toEqual([500]);
});

it('pledges never cross entries — entry B starts empty', () => {
  const a = rangeEntry();
  const b = entry({ id: 2, position: 1 });
  const cards = orgWishlistCards(
    [a, b],
    [pledge(6, 'pledged')], // entry_id 1 only
    [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  const cardB = cards.find((c) => c.row.id === 2)!;
  expect(cardB.allocation.slots[0].reservedTotal).toBe(0);
  expect(cardB.allocation.slots[0].missing).toBe(6);
});

it('a quality-less pledge counts at the slot floor, advisory', () => {
  const p = { ...pledge(2, 'pledged'), quality: null };
  const cards = orgWishlistCards(
    [rangeEntry()], [p], [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  const s = cards[0].allocation.slots[0];
  expect(s.reservedTotal).toBe(2);
  expect(s.reserved[0].quality).toBe(300);
});

it('a preset-less entry stays at the T3 baseline, precise', () => {
  const cards = orgWishlistCards(
    [entry()], [], [blueprint], [slot], [option], [item], [material], stopsFor,
  );
  expect(cards[0].mode).toBe('precise');
  expect(cards[0].presetName).toBeNull();
  expect(cards[0].alloc.slots[0].min).toBe(500);
  expect(cards[0].alloc.slots[0].max).toBe(500);
});
