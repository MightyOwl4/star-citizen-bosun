/**
 * Locker page smoke (035): the worn loadout renders all six body
 * slots with mounts under worn pieces, kits list with their actions,
 * and a piece carrying linked gear refuses to change or unequip.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { LockerPage } from '@/pages/LockerPage';

const WORN = '11111111-0000-4000-8000-00000000feed';
const KIT = '11111111-0000-4000-8000-00000000c1a0';
const LOC = '22222222-0000-4000-8000-000000000001';
const ADP = '33333333-0000-4000-8000-000000000001';
const KARNA = '33333333-0000-4000-8000-000000000002';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 19, build: '4.10', channel: 'LIVE' } }),
}));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
const report = vi.hoisted(() => ({ reportInvariant: vi.fn(), setRoute: vi.fn() }));
vi.mock('@/lib/report', () => report);
vi.mock('@/lib/api/crafting', () => ({
  useItems: () => ({
    data: [
      { uuid: ADP, name: 'ADP Core', type: 'Char_Armor_Torso', sub_type: 'Heavy', classifier: 'Heavy', grade: null, size: null, image_url: 'https://x/adp.png' },
      { uuid: KARNA, name: 'Karna Rifle', type: 'WeaponPersonal', sub_type: 'Medium', classifier: 'Ballistic', grade: null, size: 3 },
    ],
    isPending: false,
  }),
  useLocations: () => ({
    data: [{ uuid: LOC, name: 'Everus Harbor', has_storage: true, classification: 'station' }],
    isPending: false,
  }),
  useVehicles: () => ({ data: [] }),
  useItemPortsFor: () => ({
    data: [
      { item_uuid: ADP, ordinal: 0, name: 'wep_stocked_2', port_type: 'WeaponPersonal', sub_type: 'Medium', size_min: 2, size_max: 4, editable: true },
      { item_uuid: ADP, ordinal: 1, name: 'magazine_attach_1', port_type: 'WeaponAttachment', sub_type: 'Magazine', size_min: 1, size_max: 1, editable: true },
      { item_uuid: ADP, ordinal: 2, name: 'backpack', port_type: 'Char_Armor_Backpack', sub_type: null, size_min: 1, size_max: 3, editable: true },
      { item_uuid: KARNA, ordinal: 0, name: 'sight', port_type: 'WeaponAttachment', sub_type: 'IronSight', size_min: 1, size_max: 3, editable: true },
    ],
  }),
}));
vi.mock('@/lib/api/materials', () => ({
  useHoldings: () => ({
    data: [
      { id: 11, user_id: 'user-1', material_uuid: null, item_uuid: ADP, location_uuid: WORN, quality: null, quantity: 1, unit: 'count', recorded_build: '4.10', updated_at: '' },
      { id: 12, user_id: 'user-1', material_uuid: null, item_uuid: KARNA, location_uuid: WORN, quality: null, quantity: 1, unit: 'count', recorded_build: '4.10', updated_at: '' },
    ],
    isPending: false,
  }),
}));
vi.mock('@/lib/api/fleet', () => ({
  useFleet: () => ({ data: [], isPending: false }),
  useFleetLoadouts: () => ({ data: [] }),
  shipDisplayName: () => '',
}));
vi.mock('@/lib/api/locker', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useLockerKits: () => ({
    data: [
      { id: WORN, user_id: 'user-1', location_uuid: null, name: '', created_at: '', updated_at: '' },
      { id: KIT, user_id: 'user-1', location_uuid: LOC, name: 'bunker heavy', created_at: '', updated_at: '' },
    ],
    isPending: false,
  }),
  useLockerSlots: () => ({
    data: [
      { kit_id: WORN, slot_key: 'torso', item_uuid: ADP, holding_id: 11, quality: null, from_stash: true, updated_at: '' },
      { kit_id: WORN, slot_key: 'torso/0', item_uuid: KARNA, holding_id: 12, quality: null, from_stash: true, updated_at: '' },
      { kit_id: KIT, slot_key: 'legs', item_uuid: ADP, holding_id: null, quality: null, from_stash: false, updated_at: '' },
      // a stash line whose unit left — "away" (046)
      { kit_id: KIT, slot_key: 'wep_stocked_2', item_uuid: KARNA, holding_id: null, quality: 900, from_stash: true, updated_at: '' },
    ],
    isPending: false,
  }),
  useEquipGearSlot: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUnequipGearSlot: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateKit: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useStowWorn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useEquipKit: () => ({ mutate: vi.fn(), isPending: false }),
  useRenameKit: () => ({ mutate: vi.fn() }),
  useDeleteKit: () => ({ mutate: vi.fn() }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/locker']}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

it('renders the worn loadout, its mounts, and the kits rail', () => {
  render(<LockerPage />, { wrapper });
  // 7 changeable rows: six body roots + the torso's gun mount — the
  // gun's optics rail is a TILE now (magazines and the backpack gate
  // never render)
  expect(screen.getAllByRole('button', { name: 'Change…' })).toHaveLength(7);
  expect(screen.getByRole('button', { name: 'optics' })).toBeInTheDocument();
  // grouped: armor first, weapon points gathered after with loadout
  // names — mains numbered, no providing-piece plumbing
  expect(screen.getByText('Armor')).toBeInTheDocument();
  expect(screen.getByText('Weapons')).toBeInTheDocument();
  expect(screen.getByText('Weapon 1')).toBeInTheDocument();
  expect(screen.queryByText(/· torso/)).toBeNull();
  // the worn piece shows its wiki shot
  expect(document.querySelector('img[src="https://x/adp.png"]')).not.toBeNull();
  expect(screen.getByText('ADP Core')).toBeInTheDocument();
  expect(screen.getByText('Karna Rifle')).toBeInTheDocument();
  // the gun's optics rail renders; the magazine rail never does
  expect(screen.getByText('optics')).toBeInTheDocument();
  expect(screen.queryByText(/magazine/i)).toBeNull();
  // the kit card with its place and count — the count says how many
  // stash lines have left, and opens the contents (046)
  expect(screen.getByText('bunker heavy')).toBeInTheDocument();
  expect(screen.getByText(/Everus Harbor ·/)).toBeInTheDocument();
  const count = screen.getByRole('button', { name: '2 pieces · 1 away' });
  expect(screen.getByRole('button', { name: 'Equip' })).toBeInTheDocument();
  // a kit takes worn pieces in part, empty or not
  expect(screen.getByRole('button', { name: 'Stow worn here…' })).toBeInTheDocument();
  fireEvent.click(count);
  const contents = screen.getByRole('dialog');
  expect(contents).toHaveTextContent('Weapon 1');
  expect(contents).toHaveTextContent('q900');
  expect(contents).toHaveTextContent('away');
  fireEvent.click(screen.getByTitle('close'));
  expect(screen.queryByRole('dialog')).toBeNull();

  // the torso carries the linked Karna: unequip is blocked, change explains
  const torsoRow = screen.getByText('ADP Core').closest('div')!;
  const unequipBtns = screen.getAllByRole('button', { name: 'Unequip' });
  expect(unequipBtns.some((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  const changeBtns = screen.getAllByRole('button', { name: 'Change…' });
  fireEvent.click(changeBtns[2]); // Torso is the third body row
  expect(screen.getByText(/linked gear sits on it/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(torsoRow).toBeInTheDocument();
});
