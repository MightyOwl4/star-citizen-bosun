import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { LogbookSection } from '@/pages/LogbookSection';
import { LOGBOOK_KINDS } from '@/lib/logbook';

const zero = () => Object.fromEntries(LOGBOOK_KINDS.map((k) => [k, 0]));
const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  locations: [] as Array<{ id: number; occurred_at: string; payload: Record<string, unknown> }>,
  counts: {} as Record<string, number>,
  clear: vi.fn(),
}));

vi.mock('@/lib/api/logbook', () => ({
  LOCATION_PAGE: 100,
  useLogbookState: () => ({ data: state.row, isLoading: false }),
  usePlaceNames: () => ({ data: { RR_P6_LEO: 'Ruin Station', Stanton1_Lorville: 'Lorville' } }),
  useLocationHistory: () => ({ data: state.locations }),
  useLogbookCounts: () => ({ data: state.counts }),
  useClearLogbook: () => ({ mutate: state.clear, isPending: false, error: null }),
}));

beforeEach(() => {
  state.row = null;
  state.locations = [];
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

it('shows the current state, the counts that are not zero, and where you have been', () => {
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
  state.locations = [
    { id: 2, occurred_at: '2026-12-12T22:36:04.000Z', payload: { phase: 'arrived', code: 'Stanton1_Lorville' } },
    { id: 1, occurred_at: '2026-12-12T21:50:00.000Z', payload: { phase: 'left', code: 'RR_P6_LEO' } },
  ];
  show();
  expect(screen.getByText('Lorville · 2026-12-12 22:36')).toBeInTheDocument();
  expect(screen.getByText('10,040,959 aUEC · 2026-12-12 23:10')).toBeInTheDocument();
  expect(screen.getByText('Argo MOLE (SomeFriend’s)')).toBeInTheDocument();
  expect(screen.getByText('Location changes')).toBeInTheDocument();
  expect(screen.getByText('Shop purchases')).toBeInTheDocument();
  expect(screen.queryByText('Shop sales')).not.toBeInTheDocument();
  expect(screen.getByText('Ruin Station')).toBeInTheDocument();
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
