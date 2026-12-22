/**
 * The transfer box's 032 round: kind switch (deselectable), name
 * filter, and the pinning rule — a loaded row never leaves the screen
 * and always submits.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { NewTransitDialog } from '@/pages/NewTransitDialog';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';

vi.mock('@/lib/api/logistics', () => ({
  useCreateTransit: () => ({ mutateAsync: vi.fn() }),
  useLoadTransit: () => ({ mutateAsync: vi.fn() }),
}));
// the picker's autocomplete is its own test subject — one click picks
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

const holdings = [
  holding({ id: 1, material_uuid: 'm-agri-ref', quality: 700, quantity: 2 }),
  holding({ id: 2, item_uuid: 'i-rifle', quality: 500, quantity: 1, unit: 'count' }),
  holding({ id: 3, material_uuid: 'm-widow', quality: 0, quantity: 3 }),
];

function mount(initialKind?: 'material' | 'stash' | 'commodity') {
  render(
    <NewTransitDialog
      holdings={holdings}
      storageLocations={[LOC]}
      materialsByUuid={new Map([AGRI_REF, AGRI_RAW, WIDOW].map((m) => [m.uuid, m]))}
      itemsByUuid={new Map([[RIFLE.uuid, RIFLE]])}
      initialKind={initialKind}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Origin…' }));
}

it('the kind switch narrows the stock and clicking the active kind clears back to all', () => {
  mount();
  expect(screen.getByText('Agricium')).toBeInTheDocument();
  expect(screen.getByText('Karna Rifle')).toBeInTheDocument();
  expect(screen.getByText('WiDoW')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'stash' }));
  expect(screen.queryByText('Agricium')).toBeNull();
  expect(screen.queryByText('WiDoW')).toBeNull();
  expect(screen.getByText('Karna Rifle')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'stash' }));
  expect(screen.getByText('Agricium')).toBeInTheDocument();

  // q0 shop-refined sits under commodities, graded metal under materials
  fireEvent.click(screen.getByRole('button', { name: 'commodities' }));
  expect(screen.getByText('WiDoW')).toBeInTheDocument();
  expect(screen.queryByText('Agricium')).toBeNull();
});

it('the name filter narrows; a loaded row it would hide stays pinned and still counts', () => {
  mount();
  // load all Agricium by clicking its stock number
  fireEvent.click(screen.getByRole('button', { name: '2 SCU' }));
  fireEvent.change(screen.getByLabelText('filter stock by name'), { target: { value: 'wid' } });
  expect(screen.getByText('WiDoW')).toBeInTheDocument();
  expect(screen.queryByText('Karna Rifle')).toBeNull();
  // pinned: filtered out, but loaded — never out of sight, still submits
  expect(screen.getByText('Agricium')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Start transit \(1 cargo\)/ })).toBeInTheDocument();
});

it('the section the box was opened from preselects its kind', () => {
  mount('commodity');
  expect(screen.getByText('WiDoW')).toBeInTheDocument();
  expect(screen.queryByText('Agricium')).toBeNull();
  expect(screen.queryByText('Karna Rifle')).toBeNull();
});
