import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { GameVersionProvider } from '@/app/gameVersion';
import { CraftingPage } from '@/pages/CraftingPage';

// 073: blueprints nothing is known to give are hidden by default.
const TABLES: Record<string, unknown[]> = {
  game_versions: [{ id: 1, channel: 'LIVE', build: '5.0.0-LIVE.13486822', status: 'complete' }],
  items: [
    { uuid: 'i-now', name: 'Arclight Pistol', type: 'WeaponPersonal', type_label: 'Weapon', sub_type_label: 'Pistol', classifier: null, grade: null, size: 1 },
    { uuid: 'i-earlier', name: 'FR-66 Shield', type: 'Shield', type_label: 'Shield', sub_type_label: null, classifier: null, grade: null, size: 1 },
    { uuid: 'i-none', name: 'Zenith Laser', type: 'WeaponPersonal', type_label: 'Weapon', sub_type_label: 'Sniper', classifier: null, grade: null, size: 2 },
  ],
  blueprints: [
    { uuid: 'b-now', key: 'BP_NOW', output_item_uuid: 'i-now', craft_time_seconds: 60, is_available_by_default: false, unlocking_missions_count: 2, fab_type: null, fab_subtype: null, source_state: 'now', incomplete: false },
    { uuid: 'b-earlier', key: 'BP_EARLIER', output_item_uuid: 'i-earlier', craft_time_seconds: 60, is_available_by_default: false, unlocking_missions_count: 0, fab_type: null, fab_subtype: null, source_state: 'earlier', incomplete: false },
    { uuid: 'b-none', key: 'BP_NONE', output_item_uuid: 'i-none', craft_time_seconds: 60, is_available_by_default: false, unlocking_missions_count: 0, fab_type: null, fab_subtype: null, source_state: 'none', incomplete: false },
  ],
};

vi.mock('@/lib/supabase/client', () => {
  const chain = (table: string) => {
    const p: Record<string, unknown> = {};
    const self = () => p;
    for (const m of ['select', 'eq', 'in', 'order', 'range']) p[m] = self;
    p.then = (resolve: (v: unknown) => void) => resolve({ data: TABLES[table] ?? [], error: null });
    return p;
  };
  return { supabase: { from: chain } };
});

function wrapperAt(url: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
      <MemoryRouter initialEntries={[url]}>
        <QueryClientProvider client={client}>
          <GameVersionProvider>{children}</GameVersionProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );
  };
}

it('hides a blueprint with no known source by default, and says how many', async () => {
  render(<CraftingPage />, { wrapper: wrapperAt('/crafting') });
  expect(await screen.findByText('Arclight Pistol')).toBeInTheDocument();
  // given earlier (an event) is craftable by those who have it: shown
  expect(screen.getByText('FR-66 Shield')).toBeInTheDocument();
  expect(screen.queryByText('Zenith Laser')).not.toBeInTheDocument();
  const toggle = screen.getByRole('button', { name: /hide no known source · 1/i });
  expect(toggle).toHaveTextContent('✓');
  expect(screen.getByText('2 / 2')).toBeInTheDocument();
});

it('shows them, marked, when the switch is turned off', async () => {
  render(<CraftingPage />, { wrapper: wrapperAt('/crafting') });
  await userEvent.click(await screen.findByRole('button', { name: /hide no known source/i }));
  const row = (await screen.findByText('Zenith Laser')).closest('tr')!;
  expect(row).toHaveTextContent('✕');
  expect(screen.getByTitle('no known source')).toBeInTheDocument();
  expect(screen.getByText('3 / 3')).toBeInTheDocument();
  // the switch is still there to turn back on, with the same count
  expect(screen.getByRole('button', { name: /hide no known source · 1/i })).not.toHaveTextContent('✓');
});

it('the choice lives in the URL', async () => {
  render(<CraftingPage />, { wrapper: wrapperAt('/crafting?nosrc=1') });
  expect(await screen.findByText('Zenith Laser')).toBeInTheDocument();
});
