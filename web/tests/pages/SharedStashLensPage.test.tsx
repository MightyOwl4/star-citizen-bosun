/**
 * 050: a share link on a STASH lens is a gear list — item, type,
 * quality, crafted stats, count — with a Copy for chat and a
 * permalink per line. No tier grid, no boxes, no slot qualities.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { vi } from 'vitest';
import { SharedLensPage } from '@/pages/SharedLensPage';
import type { ItemRow } from '@/types/crafting';

vi.mock('@/app/gameVersion', () => ({
  useGameVersion: () => ({ selected: { id: 14, build: '4.10.3', channel: 'LIVE' } }),
}));
const answer = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/api/lensShare', () => ({
  useSharedLens: () => ({ data: answer.current, isPending: false }),
}));
const item = (uuid: string, name: string, type: string, sub: string | null): ItemRow =>
  ({ uuid, name, type_label: type, sub_type_label: sub, commodity_uuid: null }) as ItemRow;
vi.mock('@/lib/api/crafting', () => ({
  useMaterials: () => ({ data: [] }),
  useItems: () => ({
    data: [
      item('i-helmet', 'Defiance Helmet', 'Armor', 'Helmet'),
      item('i-pistol', 'Coda Pistol', 'Personal Weapon', 'Pistol'),
    ],
  }),
}));
vi.mock('@/lib/api/materials', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/materials')>()),
  useAllQualityTiers: () => ({ data: [] }),
}));

const BUNDLE = {
  consumed: false, name: 'gear for sale', description: null, live: true, one_off: false,
  owner_view: false, owner: 'MightyOwl', discord: null, recorded_build: '4.10.3',
  // a stale flag from a re-kinded row must not turn boxes on
  with_boxes: true,
  snapshot_at: '2026-12-08T10:00:00Z',
  game_version: { id: 14, channel: 'LIVE', build: '4.10.3' },
  kind: 'items',
  rows: [
    { subject_uuid: 'i-pistol', quality: 963, quantity: 1, unit: 'count',
      stats: { prime: { name: 'Damage', pct: '+7.05%' }, lines: [{ name: 'Damage', pct: '+7.05%' }, { name: 'Fire rate', pct: '+2%' }] } },
    { subject_uuid: 'i-helmet', quality: 883, quantity: 3, unit: 'count',
      stats: { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [] } },
    { subject_uuid: 'i-gone', quality: 500, quantity: 2, unit: 'count' },
  ],
};

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}
const wrapperAt = (entry: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
      <MemoryRouter initialEntries={[entry]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/l/:slug" element={<>{children}<Where /></>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );
  };

it('lists the gear by type with its stats; no grid, no box note', () => {
  answer.current = BUNDLE;
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456') });
  expect(screen.getByText('shared gear by MightyOwl')).toBeInTheDocument();
  expect(screen.queryByText(/Boxes included/)).toBeNull();
  const rows = screen.getAllByRole('row').slice(1);
  // sorted by type: (unknown) '—', Armor, Personal Weapon
  expect(rows.map((r) => r.getAttribute('data-line'))).toEqual(['i-gone|500', 'i-helmet|883', 'i-pistol|963']);
  expect(rows[1]).toHaveTextContent('Defiance Helmet');
  expect(rows[1]).toHaveTextContent('Armor › Helmet');
  expect(rows[1]).toHaveTextContent('q883');
  expect(rows[1]).toHaveTextContent('+45% Damage reduction');
  expect(rows[1]).toHaveTextContent('× 3');
  // the prime stat is not repeated among the lines
  expect(within(rows[2]).getAllByText(/Damage/)).toHaveLength(1);
  expect(rows[2]).toHaveTextContent('+2% Fire rate');
  expect(rows[0]).toHaveTextContent('(unknown item)');
});

it('filters by name and type; Copy gives the visible lines as chat text', async () => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  answer.current = BUNDLE;
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456') });
  fireEvent.change(screen.getByRole('combobox', { name: 'item type' }), { target: { value: 'Armor' } });
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenCalledWith('Defiance Helmet q883 ×3 — +45% Damage reduction');
  expect(await screen.findByText('Copied ✓')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'clear ✕' }));
  fireEvent.change(screen.getByPlaceholderText('Item name…'), { target: { value: 'coda' } });
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('Coda Pistol');
});

it('Link points the address at a line; a link naming a line lands with it marked and unfiltered', async () => {
  const writeText = vi.fn(async (_text: string) => {});
  Object.assign(navigator, { clipboard: { writeText } });
  answer.current = BUNDLE;
  const { unmount } = render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456') });
  const helmet = screen.getAllByRole('row')[2];
  fireEvent.click(within(helmet).getByRole('button', { name: 'Link' }));
  expect(screen.getByTestId('where').textContent).toBe('/l/abc123def456?item=i-helmet&q=883');
  expect(writeText.mock.calls[0][0]).toContain('item=i-helmet&q=883');
  expect(await within(helmet).findByText('Link copied ✓')).toBeInTheDocument();
  unmount();

  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456?item=i-pistol&q=963') });
  // a filter that would hide the pistol does not hide the pointed line
  fireEvent.change(screen.getByRole('combobox', { name: 'item type' }), { target: { value: 'Armor' } });
  const lines = screen.getAllByRole('row').slice(1).map((r) => r.getAttribute('data-line'));
  expect(lines).toEqual(['i-helmet|883', 'i-pistol|963']);
});

it('051: a set is one line — its name, its pieces with their stats, counted in sets', async () => {
  const writeText = vi.fn(async (_text: string) => {});
  Object.assign(navigator, { clipboard: { writeText } });
  answer.current = {
    ...BUNDLE,
    rows: [
      ...BUNDLE.rows.slice(0, 1),
      {
        subject_uuid: 'set-1', quality: 883, quantity: 2, unit: 'count',
        stats: {
          prime: null, lines: [],
          set: {
            name: 'Defiance suit',
            pieces: [
              { item_uuid: 'i-helmet', quality: 883, stats: { prime: { name: 'Damage reduction', pct: '+45%' }, lines: [] } },
              { item_uuid: 'i-gone', quality: 910 },
            ],
          },
        },
      },
    ],
  };
  render(<SharedLensPage />, { wrapper: wrapperAt('/l/abc123def456') });
  const set = screen.getAllByRole('row').find((r) => r.getAttribute('data-line') === 'set-1|883')!;
  expect(set).toHaveTextContent('Defiance suit');
  expect(set).toHaveTextContent('Set');
  expect(set).toHaveTextContent('Defiance Helmet — +45% Damage reduction');
  // a piece at another quality than the set's says so
  expect(set).toHaveTextContent('(unknown item) q910');
  expect(set).toHaveTextContent('× 2');
  // a set answers to the name of a piece
  fireEvent.change(screen.getByPlaceholderText('Item name…'), { target: { value: 'helmet' } });
  expect(screen.getAllByRole('row').slice(1).map((r) => r.getAttribute('data-line'))).toEqual(['set-1|883']);
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenCalledWith('Defiance suit q883 ×2 — set: Defiance Helmet, (unknown item) q910');
});
