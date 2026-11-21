/**
 * 043: the claims dialog behind a held cell — one line per holding
 * with its boxes, the lock (hard part loud), what the lock pins
 * (bound), what may leave and which boxes those are.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { CraftingMaterialsView } from '@/pages/CraftingMaterialsView';
import { aggregateCraftingMaterials } from '@/lib/api/materials';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';
import type { LocationRow, MaterialRow } from '@/types/crafting';

const boxesApi = vi.hoisted(() => ({ data: new Map<number, HoldingBoxRow[]>() }));
vi.mock('@/lib/api/boxes', () => ({ useHoldingBoxes: () => ({ data: boxesApi.data }) }));

const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false, has_harvestables: false,
  has_fps_mineables: false, density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};
const GOLD = {
  uuid: 'm-gold', name: 'Gold (Metal)', kind: 'refined', unit: 'scu', tier: null, category: 'Metal',
  refines_to_uuid: null, ...noFlags, image_url: null,
} as MaterialRow;
// the crafting family is decided by the ore that refines into the metal
const GOLD_ORE = {
  ...GOLD, uuid: 'm-gold-ore', name: 'Gold (Ore)', kind: 'raw_resource', category: 'Ore',
  refines_to_uuid: 'm-gold', has_ship_mineables: true,
} as MaterialRow;
const MATERIALS = [GOLD, GOLD_ORE];
const MIC = { uuid: 'l-mic', name: 'MIC-L5' } as LocationRow;
const EVERUS = { uuid: 'l-ev', name: 'Everus Harbor' } as LocationRow;
const holding = (over: Partial<HoldingRow>): HoldingRow =>
  ({
    id: 1, user_id: 'u', material_uuid: 'm-gold', item_uuid: null, location_uuid: MIC.uuid,
    quality: 864, quantity: 3, unit: 'scu', recorded_build: '4.8', updated_at: '', ...over,
  }) as HoldingRow;
const boxRow = (holding_id: number, capacity: number, fill: number, count: number): HoldingBoxRow => ({
  id: holding_id * 10 + Math.round(fill * 1000), holding_id, capacity_scu: capacity, fill_scu: fill, count,
  source: 'scan', written_at: '2026-11-14T00:00:00Z',
});

const holdings = [
  holding({ id: 1, quantity: 2.202 }), // 2 × 1 full + 1 × 1 at 0.202, lock 0.4 → one box pinned
  holding({ id: 2, location_uuid: EVERUS.uuid, quantity: 1.5 }), // unboxed, lock 0.5 → by quantity
  holding({ id: 3, quality: 500, quantity: 1 }), // T2, no claim
];

beforeEach(() => {
  boxesApi.data = new Map([[1, [boxRow(1, 1, 1, 2), boxRow(1, 1, 0.202, 1)]]]);
});

const view = (hs: HoldingRow[]) => (
  <CraftingMaterialsView
    rows={aggregateCraftingMaterials(
      hs, MATERIALS, [], [], new Map([[1, 0.4], [2, 0.5]]), new Map([[2, 0.5]]), boxesApi.data,
    )}
    locationsByUuid={new Map([[MIC.uuid, MIC], [EVERUS.uuid, EVERUS]])}
    materials={MATERIALS}
    allTiers={[]}
  />
);

function open(tierColumn = true) {
  const { rerender } = render(view(holdings));
  // the table runs T7→T0 then Total: the held cells are T4, T2, Total
  const cells = document.querySelectorAll('td[data-clickable]');
  expect(cells).toHaveLength(3);
  fireEvent.click(tierColumn ? cells[0] : cells[2]);
  return Object.assign(screen.getByRole('dialog', { name: 'boxes and claims' }), { rerender });
}

it('an open dialog follows a refetch: a box scan landing under it moves held with the boxes, never "over"', () => {
  // Everus held 1.25 unboxed; the scan writes 1 + 0.255 boxes AND sets
  // the holding to 1.255 — the boxes query lands first. The dialog
  // must read the holding fresh on each render, not from the snapshot
  // it opened on (which showed 1.25 "stale" against 1.255 of boxes).
  const dlg = open();
  const everus = () => within(dlg).getByText('Everus Harbor').closest('tr')!;
  expect(everus()).toHaveTextContent('1.5');
  expect(within(everus()).queryByText('stale')).toBeNull();
  boxesApi.data = new Map([...boxesApi.data, [2, [boxRow(2, 1, 1, 1), boxRow(2, 1, 0.255, 1)]]]);
  dlg.rerender(view(holdings.map((h) => (h.id === 2 ? { ...h, quantity: 1.255 } : h))));
  expect(everus()).toHaveTextContent('1.255');
  expect(within(everus()).queryByText('stale')).toBeNull();
  expect(within(everus()).queryByText(/undescribed/)).toBeNull();
});

it('a held tier cell opens that tier: boxes, lock, bound, free and the boxes that leave', () => {
  const dlg = open();
  expect(dlg).toHaveTextContent('Gold · boxes and claims · T4');
  const rows = within(dlg).getAllByRole('row').slice(1); // header off
  expect(rows).toHaveLength(3); // two T4 holdings + the totals foot
  const mic = rows[1]; // Everus sorts first
  expect(mic).toHaveTextContent('MIC-L5');
  expect(mic).toHaveTextContent('0.4'); // locked
  expect(mic).toHaveTextContent('0.6'); // bound: the 1 SCU box the lock pins
  expect(mic).toHaveTextContent('1.202'); // free: one full box and the partial
  const strips = within(mic).getAllByRole('img');
  expect(strips[0]).toHaveAttribute('aria-label', '2 × 1 SCU · full, 1 × 1 SCU · 0.202');
  expect(strips[1]).toHaveAttribute('aria-label', '1 × 1 SCU · full, 1 × 1 SCU · 0.202');
  const everus = rows[0];
  expect(everus).toHaveTextContent('unboxed');
  expect(everus).toHaveTextContent('by quantity (boxes unknown)');
  expect(everus).toHaveTextContent('1'); // free = 1.5 − 0.5
  expect(within(everus).getByTitle(/pledged or org custody/)).toHaveTextContent('0.5');
  expect(dlg).toHaveTextContent('2.202 of 3.702 SCU may leave · 0.6 bound in locked boxes');
  expect(within(dlg).queryByText('q500')).toBeNull(); // the other tier (T2) stays out
});

it('the Total cell opens every tier', () => {
  const dlg = open(false);
  expect(dlg).toHaveTextContent('Gold · boxes and claims');
  expect(dlg).not.toHaveTextContent('· T4');
  expect(within(dlg).getByText('q500')).toBeInTheDocument();
  expect(within(dlg).getAllByRole('row').slice(1)).toHaveLength(4);
});
