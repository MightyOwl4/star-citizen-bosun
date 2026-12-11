/**
 * 043: a sell from a boxed holding hands over whole boxes through the
 * box icon; the picks carry them to record_sell.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { TradeDialog } from '@/pages/TradeDialog';
import { buildPriceBook } from '@/lib/trade';
import type { HoldingBoxRow, HoldingRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';

const { sellSpy } = vi.hoisted(() => ({ sellSpy: vi.fn() }));
vi.mock('@/lib/api/trade', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordSell: () => ({ mutateAsync: sellSpy }),
  useRecordBuy: () => ({ mutateAsync: vi.fn() }),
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

const holdings: HoldingRow[] = [
  {
    id: 1, user_id: 'u', material_uuid: 'm-gold', item_uuid: null, location_uuid: LOC.uuid,
    quality: 864, quantity: 2, unit: 'scu', recorded_build: '4.8', updated_at: '',
  },
];
const boxes = new Map<number, HoldingBoxRow[]>([
  [1, [{ id: 1, holding_id: 1, capacity_scu: 1, fill_scu: 1, count: 2, source: 'scan', written_at: '' }]],
]);

function mount(held: HoldingRow[] = holdings) {
  render(
    <TradeDialog
      initialMode="sell"
      holdings={held}
      transits={[]}
      storageLocations={[LOC]}
      locationsByUuid={new Map([[LOC.uuid, LOC]])}
      materials={[GOLD]}
      resources={[GOLD]}
      commodityMaterials={[]}
      pieceUuids={new Set()}
      materialsByUuid={new Map([[GOLD.uuid, GOLD]])}
      itemsByUuid={new Map<string, ItemRow>()}
      commodityByItem={new Map()}
      allTiers={[]}
      book={buildPriceBook([], [], [])}
      recordedBuild="4.8"
      boxes={boxes}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByText('Stock at…'));
}

beforeEach(() => sellSpy.mockClear());

it('one box picked through the icon sells 1 SCU and the pick carries the box', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'pick boxes' }));
  fireEvent.click(screen.getByRole('button', { name: 'one more 1 SCU box' }));
  fireEvent.click(screen.getByRole('button', { name: 'done' }));
  const take = screen.getByPlaceholderText('sell…') as HTMLInputElement;
  expect(take.value).toBe('1');
  fireEvent.change(screen.getByPlaceholderText('aUEC/SCU'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sell 1 line' }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalled());
  const input = sellSpy.mock.calls[0][0];
  expect(input.source).toBe('location');
  expect(input.picks[0]).toMatchObject({ take: 1, boxes: [{ capacity: 1, fill: 1, count: 1 }] });
});

it('a typed 1.5 is by quantity: no boxes ride along', async () => {
  mount();
  fireEvent.change(screen.getByPlaceholderText('sell…'), { target: { value: '1.5' } });
  fireEvent.change(screen.getByPlaceholderText('aUEC/SCU'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sell 1 line' }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalled());
  expect(sellSpy.mock.calls[0][0].picks[0].boxes).toBeUndefined();
});

it('the full amount of an exactly boxed row is every box', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: '2 SCU' }));
  fireEvent.change(screen.getByPlaceholderText('aUEC/SCU'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sell 1 line' }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalled());
  expect(sellSpy.mock.calls[0][0].picks[0]).toMatchObject({ take: 2, boxes: [{ capacity: 1, fill: 1, count: 2 }] });
});

it('the full amount of a PARTIAL row goes by quantity: its boxes hold less than the row (BOSUN-K)', async () => {
  // 2 × 1 SCU known, 3.5 held: boxes with the whole quantity is what
  // take_from_holding refused ("the boxes hold 7.100, not 12.510")
  mount([{ ...holdings[0], quantity: 3.5 }]);
  fireEvent.click(screen.getByRole('button', { name: '3.5 SCU' }));
  fireEvent.change(screen.getByPlaceholderText('aUEC/SCU'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sell 1 line' }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalled());
  const pick = sellSpy.mock.calls[0][0].picks[0];
  expect(pick.take).toBe(3.5);
  expect(pick.boxes).toBeUndefined();
});
