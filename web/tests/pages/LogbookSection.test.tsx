import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { LogbookSection } from '@/pages/LogbookSection';
import { LOGBOOK_KINDS } from '@/lib/logbook';

const zero = () => Object.fromEntries(LOGBOOK_KINDS.map((k) => [k, 0]));
const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  events: [] as Array<{ id: number; occurred_at: string; kind: string; payload: Record<string, unknown> }>,
  asked: [] as Array<string | null>,
  more: vi.fn(),
  hasMore: false,
  counts: {} as Record<string, number>,
  clear: vi.fn(),
}));

vi.mock('@/lib/api/logbook', () => ({
  useLogbookState: () => ({ data: state.row, isLoading: false }),
  usePlaceNames: () => ({ data: { RR_P6_LEO: 'Ruin Station', Stanton1_Lorville: 'Lorville' } }),
  useLogbookEvents: (kind: string | null) => {
    state.asked.push(kind);
    return {
      data: { pages: [state.events.filter((e) => !kind || e.kind === kind)] },
      isLoading: false,
      hasNextPage: state.hasMore,
      isFetchingNextPage: false,
      fetchNextPage: state.more,
      error: null,
    };
  },
  useLogbookCounts: () => ({ data: state.counts }),
  useClearLogbook: () => ({ mutate: state.clear, isPending: false, error: null }),
}));

beforeEach(() => {
  state.row = null;
  state.events = [];
  state.asked = [];
  state.more.mockReset();
  state.hasMore = false;
  state.counts = zero();
  state.clear.mockReset();
});

const show = () => render(<LogbookSection />, { wrapper: MemoryRouter });

it('says what is sent, what never is, who sees it and for how long — also when empty', () => {
  show();
  expect(screen.getByText(/what is sent/i)).toBeInTheDocument();
  expect(screen.getByText(/the\s+other side of an aUEC transfer, and the owner of a ship you board/i)).toBeInTheDocument();
  expect(screen.getByText(/not part of any lens, organisation, share link\s+or AI connection/i)).toBeInTheDocument();
  expect(screen.getByText(/keeps 90 days of history/i)).toBeInTheDocument();
  expect(screen.getByText(/nothing here yet/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete logbook…' })).not.toBeInTheDocument();
});

it('shows the current state, the counts that are not zero, and the history', () => {
  state.row = {
    location_code: 'Stanton1_Lorville',
    location_at: '2026-12-12T22:36:04.000Z',
    location_left_at: null,
    balance: 10040959,
    balance_at: '2026-12-12T23:10:00.000Z',
    ship_name: 'Argo MOLE',
    ship_owner: 'SomeFriend',
    ship_at: '2026-12-12T22:40:00.000Z',
  };
  state.counts = { ...zero(), location: 19, purchase: 3 };
  state.events = [
    { id: 2, occurred_at: '2026-12-12T22:36:04.000Z', kind: 'location', payload: { phase: 'arrived', code: 'Stanton1_Lorville' } },
    { id: 1, occurred_at: '2026-12-12T21:50:00.000Z', kind: 'location', payload: { phase: 'left', code: 'RR_P6_LEO' } },
  ];
  show();
  expect(screen.getByText('Lorville · 2026-12-12 22:36')).toBeInTheDocument();
  expect(screen.getByText('10,040,959 aUEC · 2026-12-12 23:10')).toBeInTheDocument();
  expect(screen.getByText('Argo MOLE (SomeFriend’s)')).toBeInTheDocument();
  expect(screen.getByText('Location changes')).toBeInTheDocument();
  expect(screen.getByText('Shop purchases')).toBeInTheDocument();
  expect(screen.queryByText('Shop sales')).not.toBeInTheDocument();
  expect(screen.getByText('Left Ruin Station')).toBeInTheDocument();
  expect(screen.getByText('Arrived at Lorville')).toBeInTheDocument();
});

it('the history shows every kind, filters to one, and pages back', async () => {
  state.counts = { ...zero(), location: 1, purchase: 1, transfer: 1 };
  state.hasMore = true;
  state.events = [
    { id: 3, occurred_at: '2026-12-13T03:50:00.000Z', kind: 'transfer', payload: { direction: 'received', amount: 5000000, counterparty: 'SomeFriend' } },
    { id: 2, occurred_at: '2026-12-13T03:40:00.000Z', kind: 'purchase', payload: { quantity: 5, item: 'Drink_bottle', total: 35, shop: 'Cafe_Musain', to: 'worn' } },
    { id: 1, occurred_at: '2026-12-13T03:30:00.000Z', kind: 'location', payload: { phase: 'arrived', code: 'RR_P6_LEO' } },
  ];
  show();
  expect(screen.getByText('Received 5,000,000 aUEC from SomeFriend')).toBeInTheDocument();
  expect(screen.getByText('Bought 5 × Drink_bottle for 35 aUEC at Cafe Musain → a worn container')).toBeInTheDocument();
  const filter = screen.getByRole('combobox', { name: 'Show events of kind' });
  // only the kinds that hold something are offered
  expect(Array.from(filter.querySelectorAll('option')).map((o) => o.textContent)).toEqual([
    'All events (3)',
    'Location changes (1)',
    'Shop purchases (1)',
    'aUEC transfers (1)',
  ]);
  await userEvent.selectOptions(filter, 'purchase');
  expect(state.asked.at(-1)).toBe('purchase');
  expect(screen.queryByText('Arrived at Ruin Station')).not.toBeInTheDocument();
  expect(screen.getByText(/1 shown, newest first/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show older' }));
  expect(state.more).toHaveBeenCalledTimes(1);
});

it('deletes only after a confirm', async () => {
  state.counts = { ...zero(), balance: 4 };
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Delete logbook…' }));
  expect(state.clear).not.toHaveBeenCalled();
  expect(screen.getByText(/desktop\s+app’s own copy is not touched/i)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Delete it' }));
  expect(state.clear).toHaveBeenCalledTimes(1);
});
