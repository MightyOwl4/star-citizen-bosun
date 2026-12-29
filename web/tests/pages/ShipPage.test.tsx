import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ShipPage } from '@/pages/ShipPage';

const SHIP = '11111111-0000-4000-8000-000000000001';
const VEHICLE = '22222222-0000-4000-8000-000000000001';
const FR66 = '33333333-0000-4000-8000-000000000001';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 14, build: '4.9', channel: 'LIVE' } }),
}));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
vi.mock('@/lib/api/crafting', () => ({
  useVehicles: () => ({
    data: [{
      uuid: VEHICLE, name: 'MISC Prospector', slug: 'misc-prospector', manufacturer_name: 'MISC',
      role: 'Mining', size_label: 'Small', crew_min: 1, crew_max: 1, cargo_capacity: 32,
      speed_scm: 120, speed_max: 1000, health: 4500, shield_hp: 3168, insurance_claim_time: 10,
      insurance_expedite_time: 2, insurance_expedite_cost: 1500, image_url: 'https://x/prospector.jpg',
    }],
  }),
  useVehiclePorts: () => ({
    data: [
      { vehicle_uuid: VEHICLE, ordinal: 2, parent_ordinal: null, depth: 0, name: 'hardpoint_shield_generator', port_type: 'Shield', sub_type: 'UNDEFINED', size_min: 1, size_max: 1, editable: true, equipped_item_uuid: 'bulwark', equipped_item_name: 'Bulwark' },
      { vehicle_uuid: VEHICLE, ordinal: 11, parent_ordinal: null, depth: 0, name: 'hardpoint_mining_arm', port_type: 'ToolArm', sub_type: 'UNDEFINED', size_min: 1, size_max: 1, editable: false, equipped_item_uuid: null, equipped_item_name: 'Mining Arm' },
    ],
  }),
  useVehicleStats: () => ({ data: [] }),
  useItemPortsFor: () => ({ data: [] }),
  useItems: () => ({ data: [{ uuid: FR66, name: 'FR-66', type: 'Shield', size: 1, grade: 'A', classifier: 'Military' }] }),
  useLocations: () => ({ data: [] }),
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
vi.mock('@/lib/api/stash', () => ({ useHoldingSlotQualities: () => ({ data: [], isSuccess: true }) }));
vi.mock('@/lib/api/history', () => ({ useWriteOffShip: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock('@/lib/api/materials', () => ({
  useHoldings: () => ({
    data: [{ id: 7, user_id: 'user-1', material_uuid: null, item_uuid: FR66, location_uuid: SHIP, quality: 907, quantity: 1, unit: 'count', recorded_build: '4.9', updated_at: '' }],
    isSuccess: true,
  }),
}));
const report = vi.hoisted(() => ({ reportInvariant: vi.fn() }));
vi.mock('@/lib/report', () => report);
vi.mock('@/lib/api/fleet', () => ({
  useFleet: () => ({ data: [{ id: SHIP, user_id: 'user-1', vehicle_uuid: VEHICLE, name: 'Mining Alt', recorded_build: '4.9', created_at: '', position: null, group_label: '' }], isPending: false }),
  useLoadout: () => ({ data: [{ ship_id: SHIP, slot_key: '2', item_uuid: FR66, holding_id: 7, quality: 907, updated_at: '' }] }),
  useFleetLoadouts: () => ({ data: [{ ship_id: SHIP, slot_key: '2', item_uuid: FR66, holding_id: 7, quality: 907, updated_at: '' }] }),
  useRenameShip: () => ({ mutate: vi.fn() }),
  useRemoveShip: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useEquipPort: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUnequipPort: () => ({ mutateAsync: vi.fn(), isPending: false }),
  shipDisplayName: (s: { name: string }, v?: { name: string }) => s.name || v?.name || '',
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={[`/fleet/${SHIP}`]}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/fleet/:shipId" element={children} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

it('renders hero, header, base stats and the loadout; removal waits for the part aboard', () => {
  render(<ShipPage />, { wrapper });
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('MISC Prospector');
  expect(screen.getByText('Mining Alt')).toBeInTheDocument();
  expect(screen.getByText('MISC · Mining')).toBeInTheDocument();
  expect(screen.getByText('32 SCU')).toBeInTheDocument();
  // the shield port carries the stash-linked FR-66 at q907
  expect(screen.getByText('FR-66')).toBeInTheDocument();
  expect(screen.getByText('907')).toBeInTheDocument(); // the pill's quality
  // the crafted part's live properties trail the name (priority order)
  expect(screen.getByText('+8.1%')).toHaveAttribute('title', 'Max. Shield Strength');
  // …and the missing slot mix behind that guess is reported, once (028)
  expect(report.reportInvariant).toHaveBeenCalledWith('crafted-without-mix', { key: 'holding:7', holdingId: 7, itemUuid: FR66 });
  expect(report.reportInvariant).toHaveBeenCalledTimes(1);
  expect(screen.getByTitle(/the unit is aboard and linked/)).toHaveTextContent('stash');
  // the tool arm is read-only: no Equip button on it
  expect(screen.getAllByRole('button', { name: 'Change…' })).toHaveLength(1);
  // removal with a stash part aboard explains itself in a modal instead
  const remove = screen.getByRole('button', { name: 'Remove ship' });
  expect(remove).toBeEnabled();
  fireEvent.click(remove);
  expect(screen.getByRole('alertdialog')).toHaveTextContent(/1 part from your stash is still aboard/);
});

it('equipping over a stash part: picks with no place for it to land wait for an unequip (00093)', () => {
  render(<ShipPage />, { wrapper });
  fireEvent.click(screen.getByRole('button', { name: 'Change…' }));
  const dialog = screen.getByRole('dialog');
  // stock and library picks are loose — the linked FR-66 could not land anywhere
  const blocked = within(dialog).getAllByTitle(/unequip the FR-66 first/);
  expect(blocked.length).toBeGreaterThanOrEqual(2);
  for (const b of blocked) expect(b).toBeDisabled();
  expect(dialog).toHaveTextContent(/the FR-66 lands where the new part came from/);
});
