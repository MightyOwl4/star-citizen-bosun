/**
 * The fleet cards carry the lens-style link icon for a ship with a
 * live share: a click copies the link without opening the ship; a
 * stopped share and an unshared ship show nothing.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import { FleetPage } from '@/pages/FleetPage';

const SHARED = '11111111-0000-4000-8000-000000000001';
const STOPPED = '11111111-0000-4000-8000-000000000002';
const PLAIN = '11111111-0000-4000-8000-000000000003';
const VEHICLE = '22222222-0000-4000-8000-000000000001';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 14, build: '4.10.3', channel: 'LIVE' } }),
}));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
vi.mock('@/lib/api/crafting', () => ({
  useVehicles: () => ({
    data: [{
      uuid: VEHICLE, name: 'MISC Prospector', slug: 'misc-prospector', manufacturer_name: 'MISC',
      manufacturer_code: 'MISC', role: 'Mining', career: 'Industrial', size_label: 'Small',
      production_status: 'flight-ready', image_url: null,
    }],
    isSuccess: true,
  }),
  useVehiclePortsFor: () => ({ data: [], isSuccess: true }),
  useItemPortsFor: () => ({ data: [], isSuccess: true }),
  useItems: () => ({ data: [], isSuccess: true }),
}));
vi.mock('@/lib/api/materials', () => ({ useHoldings: () => ({ data: [], isSuccess: true }) }));
const ship = (id: string, name: string) => ({
  id, user_id: 'user-1', vehicle_uuid: VEHICLE, name, recorded_build: '4.10.3', created_at: '', position: null, group_label: '',
});
vi.mock('@/lib/api/fleet', () => ({
  useFleet: () => ({ data: [ship(SHARED, 'Shared one'), ship(STOPPED, 'Stopped one'), ship(PLAIN, 'Plain one')], isPending: false }),
  useFleetLoadouts: () => ({ data: [], isSuccess: true }),
  useReorderFleet: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/lib/api/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/share')>()),
  useShipShares: () => ({
    data: [
      { ship_id: SHARED, slug: 'abc123def456', created_at: '', snapshot_at: '', game_version_id: 14, revoked_at: null },
      { ship_id: STOPPED, slug: 'zzz999yyy888', created_at: '', snapshot_at: '', game_version_id: 14, revoked_at: '2026-11-01T00:00:00Z' },
    ],
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/fleet']}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/fleet" element={children} />
          <Route path="/fleet/:id" element={<p>ship page opened</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

it('only the ship with a live share carries the icon; a click copies the link and keeps the page', async () => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  render(<FleetPage />, { wrapper });
  expect(screen.getByText('Shared one')).toBeInTheDocument();
  expect(screen.getByText('Plain one')).toBeInTheDocument();
  const icons = screen.getAllByRole('button', { name: 'copy share link' });
  expect(icons).toHaveLength(1);
  expect(icons[0].closest('article')).toHaveTextContent('Shared one');

  fireEvent.click(icons[0]);
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/s/abc123def456`);
  expect(await screen.findByRole('button', { name: 'copy share link' })).toHaveTextContent('✓');
  // the card's own click (open the ship) did not fire
  expect(screen.queryByText('ship page opened')).toBeNull();
  expect(screen.getByText('Shared one')).toBeInTheDocument();
});
