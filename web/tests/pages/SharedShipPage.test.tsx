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
const answer = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/api/share', () => ({
  useSharedShip: () => ({ data: answer.current, isPending: false }),
}));
const LIVE = {
      revoked: false,
      ship: { vehicle_uuid: VEHICLE, name: 'Mining Alt', recorded_build: '4.9' },
      owner: 'MightyOwl',
      // q907 average, but the frozen mix says the one slot sits at q972
      loadout: [{ slot_key: '2', item_uuid: FR66, quality: 907, slots: [{ ordinal: 0, quality: 972 }] }],
      snapshot_at: '2026-08-24T10:00:00Z',
      // pinned to an OLDER catalog than the visitor's selection (14)
      game_version: { id: 12, channel: 'LIVE', build: '4.8.0-LIVE.1' },
};
const seenVersionIds = new Set<number | null>();
vi.mock('@/lib/api/crafting', () => ({
  useVehicles: (versionId: number | null) => ({
    ...(seenVersionIds.add(versionId) && {}),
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
  useBlueprints: () => ({
    data: [{ uuid: 'bp-1', output_item_uuid: FR66, craft_time_seconds: 60, is_available_by_default: true, unlocking_missions_count: 0, fab_type: null, fab_subtype: null }],
  }),
  useBlueprintSlots: () => ({ data: [{ blueprint_uuid: 'bp-1', ordinal: 0, name: 'Emitter' }] }),
  useSlotModifiers: () => ({
    data: [
      { blueprint_uuid: 'bp-1', slot_ordinal: 0, ordinal: 0, property_key: 'shield_maxhealth', start_quality: 0, end_quality: 1000, modifier_at_start: 0.9, modifier_at_end: 1.1 },
    ],
  }),
  useCraftingProperties: () => ({ data: [{ key: 'shield_maxhealth', name: 'Max. Shield Strength', unit: null, category: 'other' }] }),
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
  answer.current = LIVE;
  render(<SharedShipPage />, { wrapper });
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('MISC Prospector');
  expect(screen.getByText('Mining Alt')).toBeInTheDocument();
  expect(screen.getByText('shared loadout by MightyOwl')).toBeInTheDocument();
  // the crafted part with its quality, tagged for visitors
  expect(screen.getByText('FR-66')).toBeInTheDocument();
  expect(screen.getByText('907')).toBeInTheDocument();
  expect(screen.getByText('crafted')).toBeInTheDocument();
  // the crafted props come from the frozen slot mix (q972), not the average
  expect(screen.getByText('+9.4%')).toHaveAttribute('title', 'Max. Shield Strength');
  // the snapshot resolves against the pinned catalog, never the visitor's
  expect(seenVersionIds).toEqual(new Set([12]));
  expect(screen.getByText(/snapshot 24 Aug 2026 · LIVE 4\.8\.0-LIVE\.1/)).toBeInTheDocument();
  // read-only: no Change/Unequip anywhere
  expect(screen.queryByRole('button', { name: /Change|Unequip/ })).toBeNull();
});

it('a stopped share is a tombstone: the model, nothing else', () => {
  answer.current = { revoked: true, vehicle_uuid: VEHICLE };
  render(<SharedShipPage />, { wrapper });
  expect(screen.getByText(/This MISC Prospector loadout is no longer shared/)).toBeInTheDocument();
  expect(screen.queryByText('Mining Alt')).toBeNull();
  expect(screen.queryByText(/MightyOwl/)).toBeNull();
  expect(screen.queryByText('FR-66')).toBeNull();
});

it('an unknown slug says so without confirming anything', () => {
  answer.current = null;
  render(<SharedShipPage />, { wrapper });
  expect(screen.getByText(/no shared loadout at this link/)).toBeInTheDocument();
});
