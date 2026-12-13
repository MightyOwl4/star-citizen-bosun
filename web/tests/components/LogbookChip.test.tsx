import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { LogbookChip } from '@/components/LogbookChip/LogbookChip';
import type { LogbookState } from '@/lib/api/logbook';

const state = vi.hoisted(() => ({ row: null as LogbookState | null, namesAsked: [] as boolean[] }));

vi.mock('@/lib/api/logbook', () => ({
  useLogbookState: () => ({ data: state.row }),
  usePlaceNames: (enabled: boolean) => {
    state.namesAsked.push(enabled);
    return { data: { Stanton1_Lorville: 'Lorville' } };
  },
}));

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const base: LogbookState = {
  location_code: null,
  location_at: null,
  location_left_at: null,
  balance: null,
  balance_at: null,
  ship_name: null,
  ship_owner: null,
  ship_at: null,
};

beforeEach(() => {
  state.row = null;
  state.namesAsked = [];
});

const show = () => render(<LogbookChip />, { wrapper: MemoryRouter });

it('is absent without a logbook, and asks for no place names', () => {
  show();
  expect(screen.queryByLabelText('Logbook')).not.toBeInTheDocument();
  expect(state.namesAsked.every((asked) => asked === false)).toBe(true);
});

it('shows the place with its age and the balance short, exact in the tooltip', () => {
  state.row = {
    ...base,
    location_code: 'Stanton1_Lorville',
    location_at: minutesAgo(14),
    balance: 10_062_299,
    balance_at: minutesAgo(3),
  };
  show();
  const chip = screen.getByLabelText('Logbook');
  expect(chip).toHaveAttribute('href', '/settings/logbook');
  expect(chip).toHaveTextContent('Lorville · 14 min');
  expect(screen.getByText('10.1M')).toHaveAttribute('title', expect.stringContaining('10,062,299 aUEC'));
});

it('says when the place was left, and shows a balance alone', () => {
  state.row = { ...base, location_code: 'Stanton1_Lorville', location_at: minutesAgo(60), location_left_at: minutesAgo(5) };
  const { unmount } = show();
  expect(screen.getByLabelText('Logbook')).toHaveTextContent('left Lorville · 5 min');
  unmount();
  state.row = { ...base, balance: 742, balance_at: minutesAgo(1) };
  show();
  expect(screen.getByLabelText('Logbook')).toHaveTextContent(/^742$/);
});
