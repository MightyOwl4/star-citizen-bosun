/**
 * 043: the transfer box loads whole boxes through the box icon — the
 * one door. The icon shows only on a boxed, non-stale SCU row; a typed
 * take that equals whole boxes is adopted as by box, one that does not
 * is by quantity.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { NewTransitDialog } from '@/pages/NewTransitDialog';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';

vi.mock('@/lib/api/logistics', () => ({
  useCreateTransit: () => ({ mutateAsync: vi.fn() }),
  useLoadTransit: () => ({ mutateAsync: vi.fn() }),
}));
// 051: no sets in these fixtures — the set picks render nothing
vi.mock('@/lib/api/stashSets', () => ({ useStashSets: () => ({ data: [] }) }));
vi.mock('@/components/LocationPicker/LocationPicker', () => ({
  LocationPicker: ({
    picked,
    onPick,
    placeholder,
    locations,
  }: {
    picked: LocationRow | null;
    onPick: (l: LocationRow) => void;
    placeholder: string;
    locations: LocationRow[];
  }) => (
    <button onClick={() => onPick(locations[0])}>{picked ? picked.name : placeholder}</button>
  ),
}));

const LOC = { uuid: 'l1', name: 'Lorville' } as LocationRow;
const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false, has_harvestables: false,
  has_fps_mineables: false, density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};
const GOLD = {
  uuid: 'm-gold', name: 'Gold (Metal)', kind: 'refined', unit: 'scu', tier: null, category: 'Metal',
  refines_to_uuid: null, ...noFlags, image_url: null,
} as MaterialRow;
const TIN = { ...GOLD, uuid: 'm-tin', name: 'Tin (Metal)' } as MaterialRow;

const holding = (over: Partial<HoldingRow>): HoldingRow =>
  ({
    id: 1, user_id: 'u', material_uuid: 'm-gold', item_uuid: null, location_uuid: LOC.uuid,
    quality: 864, quantity: 3, unit: 'scu', recorded_build: '4.8', updated_at: '', ...over,
  }) as HoldingRow;
const boxRow = (holding_id: number, capacity: number, fill: number, count: number): HoldingBoxRow => ({
  id: holding_id * 10 + capacity, holding_id, capacity_scu: capacity, fill_scu: fill, count,
  source: 'scan', written_at: '2026-11-14T00:00:00Z',
});

const holdings = [
  holding({ id: 1, quantity: 3 }), // 3 × 1 SCU, boxes known
  holding({ id: 2, material_uuid: 'm-tin', quality: 700, quantity: 1.5 }), // boxes over (say 2): stale
  holding({ id: 3, material_uuid: 'm-tin', quality: 500, quantity: 1 }), // unboxed
];
const boxes = new Map<number, HoldingBoxRow[]>([
  [1, [boxRow(1, 1, 1, 3)]],
  [2, [boxRow(2, 2, 2, 1)]],
]);

function open(onClose: () => void = () => {}) {
  render(
    <NewTransitDialog
      holdings={holdings}
      storageLocations={[LOC]}
      materialsByUuid={new Map([[GOLD.uuid, GOLD], [TIN.uuid, TIN]])}
      itemsByUuid={new Map<string, ItemRow>()}
      boxes={boxes}
      onClose={onClose}
    />,
  );
  fireEvent.click(screen.getByText('Origin…'));
}

it('only the boxed, non-stale row gets the box icon', () => {
  open();
  expect(screen.getAllByRole('button', { name: 'pick boxes' })).toHaveLength(1);
});

it('the selector is its own dialog over the transit dialog, titled by the row; its clicks never close the transit', () => {
  const onClose = vi.fn();
  open(onClose);
  fireEvent.click(screen.getByRole('button', { name: 'pick boxes' }));
  const dlg = screen.getByRole('dialog', { name: 'which boxes leave' });
  expect(dlg).toHaveTextContent('Gold q864');
  expect(dlg.parentElement?.parentElement).toBe(document.body); // portalled: never clipped by the row list
  fireEvent.click(screen.getByRole('button', { name: 'all' }));
  fireEvent.click(dlg); // inside the card
  fireEvent.click(dlg.parentElement!); // the selector's own overlay closes only the selector
  expect(screen.queryByRole('dialog', { name: 'which boxes leave' })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'New transit' })).toBeInTheDocument();
});

it('picking boxes sets the take; the row reads by box', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'pick boxes' }));
  fireEvent.click(screen.getByRole('button', { name: 'one more 1 SCU box' }));
  fireEvent.click(screen.getByRole('button', { name: 'one more 1 SCU box' }));
  fireEvent.click(screen.getByRole('button', { name: 'done' }));
  const takes = screen.getAllByPlaceholderText('load…') as HTMLInputElement[];
  expect(takes[0].value).toBe('2');
  expect(screen.getByRole('button', { name: 'pick boxes' })).toHaveAttribute('title', 'by box: 2 × 1 SCU · full');
});

it('a typed 3 is adopted as three boxes, a typed 2.5 is by quantity', () => {
  open();
  const [take] = screen.getAllByPlaceholderText('load…') as HTMLInputElement[];
  fireEvent.change(take, { target: { value: '3' } });
  expect(screen.getByRole('button', { name: 'pick boxes' })).toHaveAttribute('title', 'by box: 3 × 1 SCU · full');
  fireEvent.change(take, { target: { value: '2.5' } });
  expect(screen.getByRole('button', { name: 'pick boxes' })).toHaveAttribute('title', 'load whole boxes — pick which');
});

it('"load all of it" on a boxed row is by box', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: '3 SCU' }));
  expect(screen.getByRole('button', { name: 'pick boxes' })).toHaveAttribute('title', 'by box: 3 × 1 SCU · full');
});

it('a partial row (043 v2) still offers its boxes; the undescribed rest is taken by quantity', () => {
  // 1 × 2 SCU known plus 0.5 that landed unboxed: the icon stays, "all" is
  // by quantity (2.5 is not whole boxes), a typed 2 is the box
  render(
    <NewTransitDialog
      holdings={[holding({ id: 5, material_uuid: 'm-tin', quality: 700, quantity: 2.5 })]}
      storageLocations={[LOC]}
      materialsByUuid={new Map([[GOLD.uuid, GOLD], [TIN.uuid, TIN]])}
      itemsByUuid={new Map<string, ItemRow>()}
      boxes={new Map([[5, [boxRow(5, 2, 2, 1)]]])}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByText('Origin…'));
  const pick = screen.getByRole('button', { name: 'pick boxes' });
  expect(pick).toHaveAttribute('title', 'load whole boxes — pick which');
  const [take] = screen.getAllByPlaceholderText('load…') as HTMLInputElement[];
  fireEvent.change(take, { target: { value: '2' } });
  expect(pick).toHaveAttribute('title', 'by box: 1 × 2 SCU · full');
  fireEvent.change(take, { target: { value: '2.5' } });
  expect(pick).toHaveAttribute('title', 'load whole boxes — pick which');
  // the "all of it" button after a by-box take: back to by quantity (BOSUN-K)
  fireEvent.change(take, { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: '2.5 SCU' }));
  expect(take.value).toBe('2.5');
  expect(pick).toHaveAttribute('title', 'load whole boxes — pick which');
});
