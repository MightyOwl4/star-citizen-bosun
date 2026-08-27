import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { CraftLogView } from '@/pages/CraftLogView';
import { buildPriceBook } from '@/lib/trade';
import type { ItemRow, LocationRow, MaterialRow, SlotOptionRow } from '@/types/crafting';

const BP = 'bp-1';
const CODA = 'item-coda';
const undo = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/craftLog', () => ({
  useCraftLog: () => ({
    data: [
      // two units of the same wish → one batch ×2
      { id: 3, blueprint_uuid: BP, item_uuid: CODA, quality: 907, slots: [{ ordinal: 0, quality: 850 }, { ordinal: 1, quality: 964, material_uuid: 'hadanite' }], location_uuid: 'loc-1', recorded_build: '4.10', wishlist_entry_id: 5, deducted: true, backfilled: false, crafted_at: '2026-08-27T11:00:00Z' },
      { id: 2, blueprint_uuid: BP, item_uuid: CODA, quality: 907, slots: [{ ordinal: 0, quality: 850 }, { ordinal: 1, quality: 964, material_uuid: 'hadanite' }], location_uuid: 'loc-1', recorded_build: '4.10', wishlist_entry_id: 5, deducted: true, backfilled: false, crafted_at: '2026-08-27T10:00:00Z' },
      // a backfilled free craft, older patch → its own batch
      { id: 1, blueprint_uuid: BP, item_uuid: CODA, quality: 900, slots: [{ ordinal: 0, quality: 900 }], location_uuid: null, recorded_build: null, wishlist_entry_id: null, deducted: true, backfilled: true, crafted_at: '2026-08-12T10:00:00Z' },
    ],
    isPending: false,
  }),
  useUndoCraft: () => undo,
}));

const items = new Map<string, ItemRow>([[CODA, { uuid: CODA, name: 'Coda Pistol' } as ItemRow]]);
const materials = new Map<string, MaterialRow>([
  ['iron', { uuid: 'iron', name: 'Iron', unit: 'scu' } as MaterialRow],
  ['hadanite', { uuid: 'hadanite', name: 'Hadanite', unit: 'count' } as MaterialRow],
]);
const locations = new Map<string, LocationRow>([['loc-1', { uuid: 'loc-1', name: 'Levski' } as LocationRow]]);
const options: SlotOptionRow[] = [
  { blueprint_uuid: BP, slot_ordinal: 0, ordinal: 0, kind: 'resource', material_uuid: 'iron', item_uuid: null, quantity: 0.5, min_quality: null },
  { blueprint_uuid: BP, slot_ordinal: 1, ordinal: 0, kind: 'resource', material_uuid: 'hadanite', item_uuid: null, quantity: 2, min_quality: null },
];

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

it('folds crafts into batches, totals the recipe across units, undoes one unit at a time', () => {
  render(
    <CraftLogView
      itemsByUuid={items}
      materialsByUuid={materials}
      locationsByUuid={locations}
      options={options}
      book={buildPriceBook([], [], [])}
      buyUuids={(u) => [u]}
    />,
    { wrapper },
  );
  expect(screen.getByText('3 crafts · 2 batches')).toBeInTheDocument();
  expect(screen.getByText('×2')).toBeInTheDocument();
  // patch separators: 4.10 vs (unknown)
  expect(screen.getByText('4.10', { selector: 'div' })).toBeInTheDocument();
  expect(screen.getByText('est.')).toBeInTheDocument();
  // expand the ×2 batch: totals are summed (2 × 0.5 SCU iron, 2 × 2 hadanite)
  fireEvent.click(screen.getAllByText('q907')[0]);
  expect(screen.getByText('Hadanite')).toBeInTheDocument();
  expect(screen.getByText('4')).toBeInTheDocument();
  expect(screen.getByText(/^1 SCU$/)).toBeInTheDocument();
  // two units listed, each with its own undo; take the first
  const undos = screen.getAllByRole('button', { name: 'Undo…' });
  expect(undos).toHaveLength(2);
  fireEvent.click(undos[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Undo craft' }));
  expect(undo.mutate).toHaveBeenCalledWith(
    { logId: 3, refunds: [
      { materialUuid: 'iron', quality: 850, quantity: 0.5, unit: 'scu' },
      { materialUuid: 'hadanite', quality: 964, quantity: 2, unit: 'count' },
    ] },
    expect.anything(),
  );
  // the backfilled batch offers no undo
  fireEvent.click(screen.getByText('q900'));
  expect(screen.queryAllByRole('button', { name: 'Undo…' }).filter((b) => b.closest('li')?.textContent?.includes('est.'))).toHaveLength(0);
});
