/**
 * The trade box's 033 round: the Buy-or-Sell chooser, the storage-kind
 * switch on both modes, pinned sell takes, and item/commodity buy
 * lines (items at the fixed q500 convention, commodities flat q0).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { TradeDialog, type TradePrefill } from '@/pages/TradeDialog';
import { buildPriceBook } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';

const sellSpy = vi.fn().mockResolvedValue(undefined);
const buySpy = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/api/trade', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordSell: () => ({ mutateAsync: sellSpy }),
  useRecordBuy: () => ({ mutateAsync: buySpy }),
}));
// the picker's autocomplete is its own test subject — one click picks
// 051: no sets in these fixtures — the set picks render nothing
// 070: one test hands the dialog a set
let stashSets: unknown[] = [];
vi.mock('@/lib/api/stashSets', () => ({ useStashSets: () => ({ data: stashSets }) }));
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

const LOC = { uuid: 'l1', name: 'Everus Harbor' } as LocationRow;

const noFlags = {
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
  density_g_per_cc: null,
  instability: null,
  resistance: null,
  volatility: null,
  volatility_health_decay: null,
  signature: null,
};
const mat = (
  uuid: string,
  name: string,
  kind: MaterialRow['kind'],
  category: string | null,
  refines_to_uuid: string | null = null,
): MaterialRow => ({
  uuid, name, kind, unit: 'scu', tier: null, category, refines_to_uuid,
  ...noFlags, image_url: null,
});
const AGRI_REF = mat('m-agri-ref', 'Agricium', 'refined', 'Metal');
const AGRI_RAW = mat('m-agri-raw', 'Raw Agricium', 'raw_resource', 'Ore', 'm-agri-ref');
const WIDOW = mat('m-widow', 'WiDoW', 'raw_resource', 'Vice');
const RIFLE = { uuid: 'i-rifle', name: 'Karna Rifle', commodity_uuid: null } as ItemRow;

const holding = (over: Partial<HoldingRow>): HoldingRow =>
  ({
    id: 1,
    user_id: 'u',
    material_uuid: null,
    item_uuid: null,
    location_uuid: LOC.uuid,
    quality: null,
    quantity: 1,
    unit: 'scu',
    recorded_build: null,
    updated_at: '',
    ...over,
  }) as HoldingRow;

function mount(
  initialMode: 'sell' | 'buy' | null,
  initialKind?: 'material' | 'stash' | 'commodity',
  extra: { holdings?: HoldingRow[]; prefill?: TradePrefill } = {},
) {
  render(
    <TradeDialog
      initialMode={initialMode}
      initialKind={initialKind}
      prefill={extra.prefill}
      holdings={[
        ...(extra.holdings ?? []),
        holding({ id: 1, material_uuid: 'm-agri-ref', quality: 700, quantity: 2 }),
        holding({ id: 2, item_uuid: 'i-rifle', quality: 500, quantity: 1, unit: 'count' }),
        holding({ id: 3, material_uuid: 'm-widow', quality: 0, quantity: 3 }),
      ]}
      transits={[]}
      storageLocations={[LOC]}
      locationsByUuid={new Map([[LOC.uuid, LOC]])}
      materials={[AGRI_REF, AGRI_RAW, WIDOW]}
      resources={[AGRI_REF]}
      commodityMaterials={[WIDOW]}
      pieceUuids={new Set()}
      materialsByUuid={new Map([AGRI_REF, AGRI_RAW, WIDOW].map((m) => [m.uuid, m]))}
      itemsByUuid={new Map([[RIFLE.uuid, RIFLE]])}
      commodityByItem={new Map()}
      allTiers={[]}
      book={buildPriceBook([], [], [])}
      recordedBuild="4.10"
      onClose={() => {}}
    />,
  );
}

beforeEach(() => {
  stashSets = [];
  sellSpy.mockClear();
  buySpy.mockClear();
});

it('opens on the chooser when no mode is given, and Sell… swaps in the sell form', () => {
  mount(null);
  expect(screen.getByText('record a purchase — the goods land in your storage')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Sell…/ }));
  expect(screen.getByText('From')).toBeInTheDocument();
});

it('sell: the kind switch narrows the stock, and an entered take pins when filtered out', () => {
  mount('sell');
  fireEvent.click(screen.getByRole('button', { name: 'Stock at…' }));
  expect(screen.getByText('Agricium')).toBeInTheDocument();
  expect(screen.getByText('Karna Rifle')).toBeInTheDocument();
  expect(screen.getByText('WiDoW')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'stash' }));
  expect(screen.queryByText('Agricium')).toBeNull();
  // load the rifle in full (its stock number)
  fireEvent.click(screen.getByRole('button', { name: '×1' }));

  // switch away — the loaded rifle stays pinned and still counts
  fireEvent.click(screen.getByRole('button', { name: 'materials' }));
  expect(screen.getByText('Agricium')).toBeInTheDocument();
  expect(screen.getByText('Karna Rifle')).toBeInTheDocument();
  expect(screen.queryByText('WiDoW')).toBeNull();
  expect(screen.getByRole('button', { name: /Sell 1 line/ })).toBeInTheDocument();
});

it('buy: stash kind picks an item — fixed q500, count unit, per-piece price in the payload', async () => {
  mount('buy', 'stash');
  fireEvent.change(screen.getAllByPlaceholderText('Item…')[0], { target: { value: 'kar' } });
  fireEvent.click(screen.getByText('Karna Rifle'));
  expect(screen.getByTitle(/loot\/shop convention/)).toHaveTextContent('q500');

  const qty = screen.getAllByPlaceholderText('pcs')[0];
  fireEvent.change(qty, { target: { value: '2' } });
  fireEvent.change(screen.getAllByPlaceholderText('total aUEC')[0], { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Deliver to…' }));
  fireEvent.click(screen.getByRole('button', { name: /Buy 1 line/ }));

  expect(buySpy).toHaveBeenCalledTimes(1);
  expect(buySpy.mock.calls[0][0].lines).toEqual([
    { material_uuid: null, item_uuid: 'i-rifle', quality: 500, quantity: 2, unit: 'count', unitPrice: 500 },
  ]);
});

it('buy: a flat commodity locks to q0 whatever the facility', () => {
  mount('buy', 'commodity');
  // leave the kiosk so the q0 can only come from the commodity rule
  fireEvent.click(screen.getByRole('button', { name: 'discord' }));
  fireEvent.change(screen.getAllByPlaceholderText('Material…')[0], { target: { value: 'wid' } });
  fireEvent.click(screen.getByText('WiDoW'));
  const q = screen.getByTitle('commodities trade flat at q0');
  expect(q).toBeDisabled();
  expect(q).toHaveValue('0');
});

it('sell: bundle (047) — unpriced lines pass, the lot total is required, the payload carries nulls + the total; the kiosk has no switch', () => {
  mount('sell');
  // kiosk: no bundle
  expect(screen.queryByRole('button', { name: 'bundle' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'uex' }));
  fireEvent.click(screen.getByRole('button', { name: 'bundle' }));
  fireEvent.click(screen.getByRole('button', { name: 'Stock at…' }));
  // the full agricium stock, no price typed — "in bundle"
  fireEvent.click(screen.getByRole('button', { name: '2 SCU' }));
  expect(screen.getAllByPlaceholderText('in bundle')[0]).toHaveValue('');
  expect(screen.queryByText(/invalid/)).toBeNull();
  const submit = screen.getByRole('button', { name: 'Sell 1 line · bundle' });
  expect(submit).toBeDisabled();
  expect(screen.getByText('type the bundle total')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('bundle total'), { target: { value: '9.5M' } });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  expect(sellSpy).toHaveBeenCalledTimes(1);
  const input = sellSpy.mock.calls[0][0];
  expect(input.bundleTotal).toBe(9_500_000);
  expect(input.picks.map((p: { unitPrice: number | null; take: number }) => [p.take, p.unitPrice])).toEqual([[2, null]]);
});

it('sell from a suggestion: picking a set keeps the transferred amount as the set price and names the set (070)', () => {
  stashSets = [
    { id: 's1', name: 'Woodland suit', pieces: [{ itemUuid: 'i-helm', quality: 900 }, { itemUuid: 'i-core', quality: 900 }] },
  ];
  mount('sell', undefined, {
    holdings: [
      holding({ id: 11, item_uuid: 'i-helm', quality: 900, quantity: 2, unit: 'count' }),
      holding({ id: 12, item_uuid: 'i-core', quality: 900, quantity: 2, unit: 'count' }),
    ],
    prefill: {
      kind: 'player', mode: 'sell', eventId: 7, at: '2026-12-22T18:00:00Z', materialUuid: null, scu: null,
      unitPrice: null, total: 4_200_000, counterparty: 'SomePilot', locationUuid: null, placeLabel: 'somewhere',
    },
  });
  if (screen.queryByRole('button', { name: 'Stock at…' })) fireEvent.click(screen.getByRole('button', { name: 'Stock at…' }));
  fireEvent.click(screen.getByRole('button', { name: /\+ Woodland suit/ }));
  // the amount the logbook saw is the bundle total — not lost with the line prices
  expect(screen.getByLabelText('bundle total')).toHaveValue('4200000');
  expect(screen.getByText(/recorded as “Woodland suit”/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sell 2 lines · bundle' }));
  expect(sellSpy).toHaveBeenCalledTimes(1);
  const input = sellSpy.mock.calls[0][0];
  expect(input.bundleTotal).toBe(4_200_000);
  expect(input.bundleSet).toEqual({ name: 'Woodland suit', count: 1 });
});

it('sell from a suggestion: the bundle button takes the transferred amount too; a lot that is no set stays a bundle (070)', () => {
  mount('sell', undefined, {
    prefill: {
      kind: 'player', mode: 'sell', eventId: 7, at: '2026-12-22T18:00:00Z', materialUuid: null, scu: null,
      unitPrice: null, total: 900_000, counterparty: null, locationUuid: null, placeLabel: 'somewhere',
    },
  });
  if (screen.queryByRole('button', { name: 'Stock at…' })) fireEvent.click(screen.getByRole('button', { name: 'Stock at…' }));
  fireEvent.click(screen.getByRole('button', { name: '2 SCU' }));
  fireEvent.click(screen.getByRole('button', { name: 'bundle' }));
  expect(screen.getByLabelText('bundle total')).toHaveValue('900000');
  expect(screen.queryByText(/recorded as/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sell 1 line · bundle' }));
  expect(sellSpy.mock.calls[0][0].bundleSet).toBeNull();
});
