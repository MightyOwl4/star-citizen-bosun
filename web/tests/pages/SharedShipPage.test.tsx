import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { SharedShipPage } from '@/pages/SharedShipPage';

const VEHICLE = '22222222-0000-4000-8000-000000000001';
const FR66 = '33333333-0000-4000-8000-000000000001';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 14, build: '4.9', channel: 'LIVE' } }),
}));
vi.mock('@/lib/api/share', () => ({
  useSharedShip: () => ({
    data: {
      ship: { vehicle_uuid: VEHICLE, name: 'Mining Alt', recorded_build: '4.9' },
      owner: 'MightyOwl',
      loadout: [{ slot_key: '2', item_uuid: FR66, quality: 907 }],
    },
    isPending: false,
  }),
}));
vi.mock('@/lib/api/crafting', () => ({
  useVehicles: () => ({
    data: [{
      uuid: VEHICLE, name: 'MISC Prospector', slug: 'misc-prospector', manufacturer_name: 'MISC',
      manufacturer_code: 'MISC', role: 'Mining', career: 'Industrial', size_label: 'Small',
      cargo_capacity: 32, personal_inventory_scu: null, speed_scm: 120, speed_max: 1000,
      health: 4500, mass: 67000, image_url: 'https://x/prospector.jpg',
    }],
  }),
  useVehiclePorts: () => ({
    data: [
      { vehicle_uuid: VEHICLE, ordinal: 2, parent_ordinal: null, depth: 0, name: 'hardpoint_shield_generator', port_type: 'Shield', sub_type: 'UNDEFINED', size_min: 1, size_max: 1, editable: true, equipped_item_uuid: 'bulwark', equipped_item_name: 'Bulwark' },
    ],
  }),
  useVehicleStats: () => ({ data: [] }),
  useItemPortsFor: () => ({ data: [] }),
  useItems: () => ({ data: [{ uuid: FR66, name: 'FR-66', type: 'Shield', size: 1, grade: 'A', classifier: 'Military' }] }),
  useBlueprints: () => ({ data: [] }),
  useSlotModifiers: () => ({ data: [] }),
  useCraftingProperties: () => ({ data: [] }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/s/abc123def456']}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/s/:slug" element={children} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

it('renders the shared build read-only: no actions, visitor-voiced tags', () => {
  render(<SharedShipPage />, { wrapper });
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('MISC Prospector');
  expect(screen.getByText('Mining Alt')).toBeInTheDocument();
  expect(screen.getByText('shared loadout by MightyOwl')).toBeInTheDocument();
  // the crafted part with its quality, tagged for visitors
  expect(screen.getByText('FR-66')).toBeInTheDocument();
  expect(screen.getByText('907')).toBeInTheDocument();
  expect(screen.getByText('crafted')).toBeInTheDocument();
  // read-only: no Change/Unequip anywhere
  expect(screen.queryByRole('button', { name: /Change|Unequip/ })).toBeNull();
});
