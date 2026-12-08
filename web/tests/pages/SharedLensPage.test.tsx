/**
 * 044: a shared lens that opted in says "click on any cell", and a
 * cell opens the box availability behind it — per exact quality, one
 * glyph row per box size biggest first (only a partial spells its
 * fill), one Copy giving the WTS wording for the lot. A
 * link without the flag behaves as before: no note, no click.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { vi } from 'vitest';
import { SharedLensPage } from '@/pages/SharedLensPage';
import type { ItemRow, MaterialRow } from '@/types/crafting';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 14, build: '4.10.3', channel: 'LIVE' } }),
}));
const answer = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/api/lensShare', () => ({
  useSharedLens: () => ({ data: answer.current, isPending: false }),
}));
const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false, has_harvestables: false,
  has_fps_mineables: false, density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};
const GOLD = {
  uuid: 'm-gold', name: 'Gold (Metal)', kind: 'refined', unit: 'scu', tier: null, category: 'Metal',
  refines_to_uuid: null, ...noFlags, image_url: null,
} as MaterialRow;
const GOLD_ORE = {
  ...GOLD, uuid: 'm-gold-ore', name: 'Gold (Ore)', kind: 'raw_resource', category: 'Ore',
  refines_to_uuid: 'm-gold', has_ship_mineables: true,
} as MaterialRow;
// a gem: a hand-mined commodity that items point at — counted in pieces
const BERADOM = {
  ...GOLD, uuid: 'm-ber', name: 'Beradom', kind: 'raw_resource', category: 'Mineral', unit: 'count',
  refines_to_uuid: null, has_fps_mineables: true,
} as MaterialRow;
const BERADOM_ITEM = { uuid: 'i-ber', name: 'Beradom', commodity_uuid: 'm-ber' } as ItemRow;
vi.mock('@/lib/api/crafting', () => ({
  useMaterials: () => ({ data: [GOLD, GOLD_ORE, BERADOM] }),
  useItems: () => ({ data: [BERADOM_ITEM] }),
}));
vi.mock('@/lib/api/materials', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/materials')>()),
  useAllQualityTiers: () => ({ data: [] }),
}));

const BUNDLE = {
  consumed: false,
  name: 'for the ad',
  description: null,
  live: true,
  one_off: false,
  owner_view: false,
  owner: 'MightyOwl',
  discord: null,
  recorded_build: '4.10.3',
  with_boxes: true,
  snapshot_at: '2026-11-17T10:00:00Z',
  game_version: { id: 14, channel: 'LIVE', build: '4.10.3' },
  rows: [
    // q864: three full boxes and a partial, merged across places
    { subject_uuid: 'm-gold', quality: 864, quantity: 3.202, unit: 'scu',
      boxes: [{ capacity: 1, fill: 1, count: 3 }, { capacity: 1, fill: 0.202, count: 1 }] },
    // q500: released by quantity — no boxes known
    { subject_uuid: 'm-gold', quality: 500, quantity: 1, unit: 'scu' },
  ],
};

// the address bar, readable from the test (v2: the open cell lives there)
function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}
const where = () => screen.getByTestId('where').textContent;

const wrapperAt = (entry: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
      <MemoryRouter initialEntries={[entry]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route
              path="/l/:slug"
              element={
                <>
                  {children}
                  <Where />
                </>
              }
            />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );
  };
const wrapper = wrapperAt('/l/abc123def456');

it('with boxes: the note shows, a cell opens that tier, the Total every tier; Copy gives the chat text', async () => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  answer.current = BUNDLE;
  render(<SharedLensPage />, { wrapper });
  expect(screen.getByText(/click on any cell for box availability/)).toBeInTheDocument();
  // the table runs T7→T0 then Total: the held cells are T4, T2, Total
  const cells = document.querySelectorAll('td[data-clickable]');
  expect(cells).toHaveLength(3);

  fireEvent.click(cells[0]);
  let dlg = screen.getByRole('dialog', { name: 'box availability' });
  expect(dlg).toHaveTextContent('Gold · box availability · T4');
  // v2: the open cell is in the address bar — the permalink
  expect(where()).toBe('/l/abc123def456?mat=m-gold&t=4');
  expect(dlg).toHaveTextContent('q864 · 3.202 SCU');
  const rows = within(dlg).getAllByRole('listitem');
  expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['3 × 1 SCU · full', '1 × 1 SCU · 0.202']);
  // every row spells what a box holds: its size when full, its fill when partial
  expect(rows[0]).toHaveTextContent(/^3×1$/);
  expect(rows[1]).toHaveTextContent(/^0\.202$/);
  expect(dlg.querySelector('pre')).toBeNull();
  expect(dlg).not.toHaveTextContent('q500');
  fireEvent.click(within(dlg).getByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenCalledWith('Gold q864 — 3.202 SCU\n1 SCU - 3 pcs\n0.202 SCU - 1 pcs');
  expect(await within(dlg).findByText('Copied ✓')).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(where()).toBe('/l/abc123def456');

  fireEvent.click(cells[2]);
  dlg = screen.getByRole('dialog', { name: 'box availability' });
  expect(where()).toBe('/l/abc123def456?mat=m-gold');
  expect(dlg).toHaveTextContent('q864 · 3.202 SCU');
  expect(dlg).toHaveTextContent('q500 · 1 SCU');
  expect(dlg).toHaveTextContent('boxes not recorded — ask the owner');
  fireEvent.click(within(dlg).getByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenLastCalledWith(
    'Gold q864 — 3.202 SCU\n1 SCU - 3 pcs\n0.202 SCU - 1 pcs\n\nGold q500 — 1 SCU',
  );
});

it('v2: a link that names a cell lands with it open; Link copies the address; a filter never hides it', async () => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  answer.current = BUNDLE;
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?mat=m-gold&t=4') });
  const dlg = screen.getByRole('dialog', { name: 'box availability' });
  expect(dlg).toHaveTextContent('Gold · box availability · T4');
  expect(dlg).toHaveTextContent('q864 · 3.202 SCU');
  expect(dlg).not.toHaveTextContent('q500');
  fireEvent.click(within(dlg).getByRole('button', { name: 'Link' }));
  expect(writeText).toHaveBeenCalledWith(window.location.href);
  expect(await within(dlg).findByText('Link copied ✓')).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(where()).toBe('/l/abc123def456');
});

it('v2: a link naming a cell the list does not have, or a tier that is not one, opens nothing or the Total', () => {
  answer.current = BUNDLE;
  const { unmount } = render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?mat=m-nope&t=4') });
  expect(screen.queryByRole('dialog')).toBeNull();
  unmount();
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?mat=m-gold&t=x') });
  const dlg = screen.getByRole('dialog', { name: 'box availability' });
  expect(dlg).toHaveTextContent('Gold · box availability');
  expect(dlg).not.toHaveTextContent('· T');
  expect(dlg).toHaveTextContent('q500 · 1 SCU');
});

it('pieces (gems) are never boxed: the dialog shows the line alone, no "boxes not recorded"', () => {
  answer.current = { ...BUNDLE, rows: [{ subject_uuid: 'm-ber', quality: 881, quantity: 1, unit: 'count' }] };
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?mat=m-ber&t=4') });
  const dlg = screen.getByRole('dialog', { name: 'availability' });
  expect(dlg).toHaveTextContent('Beradom · availability · T4');
  expect(dlg).not.toHaveTextContent('box availability');
  expect(dlg).toHaveTextContent('q881 · 1 ×');
  expect(dlg).not.toHaveTextContent('boxes not recorded');
});

it('v2: without the flag a cell link opens nothing', () => {
  answer.current = { ...BUNDLE, with_boxes: false, rows: BUNDLE.rows.map(({ boxes: _b, ...r }) => r) };
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?mat=m-gold&t=4') });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('without the flag the page is as before: no note, nothing to click', () => {
  answer.current = { ...BUNDLE, with_boxes: false, rows: BUNDLE.rows.map(({ boxes: _b, ...r }) => r) };
  render(<SharedLensPage />, { wrapper });
  expect(screen.getByText('for the ad')).toBeInTheDocument();
  expect(screen.queryByText(/box availability/)).toBeNull();
  expect(document.querySelectorAll('td[data-clickable]')).toHaveLength(0);
});
