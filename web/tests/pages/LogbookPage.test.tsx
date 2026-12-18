import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { LogbookPage } from '@/pages/LogbookPage';

const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  days: [] as Array<Record<string, unknown>>,
  buckets: [] as Array<Record<string, unknown>>,
  bucketsAsked: [] as Array<[number | null, number]>,
  bucketsPending: false,
  ships: [] as Array<Record<string, unknown>>,
  places: [] as Array<Record<string, unknown>>,
  yields: [] as Array<Record<string, unknown>>,
  play: [] as Array<Record<string, unknown>>,
  zone: null as string | null,
  trades: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  total: 0,
  asked: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/api/logbook', () => ({
  useLogbookState: () => ({ data: state.row, isPending: false }),
  usePlaceNames: () => ({ data: { RR_P6_LEO: 'Ruin Station', Stanton1_Lorville: 'Lorville' } }),
}));
vi.mock('@/lib/api/insights', () => ({
  useBalanceDaily: () => ({ data: state.days, isPending: false, error: null }),
  useBalanceBuckets: (hours: number | null, days: number) => {
    state.bucketsAsked.push([hours, days]);
    return { data: hours === null || state.bucketsPending ? undefined : state.buckets, isPending: hours === null || state.bucketsPending };
  },
  useShipCounts: () => ({ data: state.ships, isPending: false, error: null }),
  usePlaytimeDaily: () => ({ data: state.play, isPending: false, error: null }),
  usePlaceCounts: () => ({ data: state.places, isPending: false, error: null }),
  useRefinedYields: () => ({ data: state.yields, isPending: false, error: null }),
  useLogbookEventPage: (f: Record<string, unknown>) => {
    state.asked.push(f);
    return { data: { events: state.events, total: state.total }, isPending: false, error: null };
  },
}));
vi.mock('@/lib/api/timezone', () => ({ useSavedTimeZone: () => ({ data: state.zone }) }));
vi.mock('@/lib/api/trade', () => ({ useTrades: () => ({ data: state.trades, isPending: false, error: null }) }));
vi.mock('@/lib/api/crafting', () => ({
  useMaterials: () => ({ data: [{ uuid: 'gold', name: 'Gold' }, { uuid: 'iron', name: 'Iron' }] }),
  useItems: () => ({ data: [{ uuid: 'gun', name: 'Karna Rifle' }] }),
}));
vi.mock('@/app/gameVersion', () => ({ useGameVersion: () => ({ selected: { id: 1, build: '4.10.3' } }) }));

const recent = () => new Date(Date.now() - 5 * 86_400_000).toISOString();
const SOME_STATE = { location_code: 'RR_P6_LEO', balance: 700 };

beforeEach(() => {
  state.row = null;
  state.days = [];
  state.buckets = [];
  state.bucketsAsked = [];
  state.bucketsPending = false;
  state.ships = [];
  state.places = [];
  state.yields = [];
  state.play = [];
  state.zone = null;
  state.trades = [];
  state.events = [];
  state.total = 0;
  state.asked = [];
});

const show = (tab: string) =>
  render(
    <MemoryRouter initialEntries={[`/logbook/${tab}`]}>
      <Routes>
        <Route path="/logbook/:tab" element={<LogbookPage />} />
      </Routes>
    </MemoryRouter>,
  );

it('has the seven tabs, and an unknown one lands on the wealth monitor', () => {
  show('nope');
  expect(screen.getAllByRole('link').map((a) => a.textContent).slice(0, 7)).toEqual([
    'Wealth monitor',
    'Playtime',
    'Most loved ship',
    'Home sweet home',
    'Most mined ore',
    'Top earners',
    'Raw data',
  ]);
  expect(screen.getByRole('heading', { name: 'Wealth monitor' })).toBeInTheDocument();
});

it('wealth: without any logbook it says where the logbook starts', () => {
  show('wealth');
  expect(screen.getByText('The logbook is not on.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Settings → Logbook' })).toHaveAttribute('href', '/settings/logbook');
});

it('wealth: a logbook without a balance points at the game’s telemetry', () => {
  state.row = { location_code: 'RR_P6_LEO', balance: null };
  show('wealth');
  expect(screen.getByText(/telemetry has not been read yet/i)).toBeInTheDocument();
  expect(screen.queryByText('The logbook is not on.')).not.toBeInTheDocument();
});

it('wealth: 7 and 30 days draw finer candles — an hour, six hours — and the table stays by day', async () => {
  state.row = SOME_STATE;
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  state.days = [
    { day: iso(now - 40 * 86_400_000), opening: 500, low: 400, high: 900, closing: 800, readings: 4 },
    { day: iso(now - 86_400_000), opening: 800, low: 700, high: 800, closing: 700, readings: 2 },
  ];
  const hour = Math.floor(now / 3_600_000) * 3_600_000;
  state.buckets = [
    { ms: hour - 26 * 3_600_000, opening: 800, low: 750, high: 800, closing: 750, readings: 1 },
    { ms: hour - 25 * 3_600_000, opening: 750, low: 700, high: 750, closing: 700, readings: 1, estimated: true },
  ];
  const { container } = show('wealth');
  expect(state.bucketsAsked.at(-1)).toEqual([null, 90]);
  expect(container.querySelectorAll('[class*="candleBody"]')).toHaveLength(2);

  await userEvent.click(screen.getByRole('button', { name: '7 d' }));
  expect(state.bucketsAsked.at(-1)).toEqual([1, 7]);
  expect(screen.getByRole('img', { name: 'aUEC balance, 1-hour candles' })).toBeInTheDocument();
  expect(container.querySelectorAll('[class*="candleBody"]')).toHaveLength(2);
  // the readings are older than the window: every hour of the seven days has its slot
  expect(container.querySelectorAll('[class*="idle"]')).toHaveLength(7 * 24 - 2);
  expect(container.querySelectorAll('[data-estimated]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-midnight]')).toHaveLength(7);
  expect(screen.getByText(/a candle is an hour of your clock/)).toBeInTheDocument();
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(2);

  await userEvent.click(screen.getByRole('button', { name: '30 d' }));
  expect(state.bucketsAsked.at(-1)).toEqual([6, 30]);
  expect(screen.getByRole('img', { name: 'aUEC balance, 6-hour candles' })).toBeInTheDocument();
});

it('wealth: while the finer candles load the plot waits — no daily chart flashes by; 90 days never waits', async () => {
  state.row = SOME_STATE;
  state.days = [{ day: '2026-12-12', opening: 500, low: 400, high: 900, closing: 800, readings: 4 }];
  state.bucketsPending = true;
  show('wealth');
  expect(screen.getByRole('img', { name: 'aUEC balance, daily candles' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '7 d' }));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('loading candles');
  expect(screen.getByRole('table')).toBeInTheDocument();
});

it('wealth: draws the days, the change since the first, and a table newest first', () => {
  state.row = SOME_STATE;
  state.days = [
    { day: '2026-12-12', opening: 500, low: 400, high: 900, closing: 800, readings: 4 },
    { day: '2026-12-13', opening: 800, low: 700, high: 800, closing: 700, readings: 2 },
  ];
  show('wealth');
  expect(screen.getByRole('img', { name: 'aUEC balance, daily candles' })).toBeInTheDocument();
  expect(screen.getByText('Since 2026-12-12').nextSibling).toHaveTextContent('▲ +200');
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['2026-12-13', '2026-12-12']);
  expect(within(rows[0]).getAllByRole('cell').at(-1)).toHaveTextContent('−100');
  expect(screen.getByText(/Two days of readings so far/)).toBeInTheDocument();
});

it('wealth: says whose days these are, by the saved zone or UTC without one', () => {
  state.row = SOME_STATE;
  state.days = [{ day: '2026-12-13', opening: 800, low: 700, high: 800, closing: 700, readings: 2 }];
  const { unmount } = show('wealth');
  expect(screen.getByText(/Days are yours — UTC until a time zone is saved/)).toBeInTheDocument();
  unmount();
  state.zone = 'Europe/Sofia';
  show('wealth');
  expect(screen.getByText(/Days are yours \(Europe\/Sofia\)/)).toBeInTheDocument();
});

it('wealth: an estimated day is marked under the chart and in the table', () => {
  state.row = SOME_STATE;
  state.days = [
    { day: '2026-12-12', opening: 500, low: 500, high: 800, closing: 800, readings: 2, estimated: true },
    { day: '2026-12-13', opening: 800, low: 700, high: 800, closing: 700, readings: 2 },
  ];
  const { container } = show('wealth');
  expect(container.querySelectorAll('[data-estimated]')).toHaveLength(1);
  expect(screen.getByText(/A dot under a candle marks an estimate/)).toBeInTheDocument();
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['2026-12-13', '2026-12-12estimated']);
});

it('playtime: without sessions it says which desktop version records them', () => {
  state.row = SOME_STATE;
  const { unmount } = show('playtime');
  expect(screen.getByText('No session recorded yet.')).toBeInTheDocument();
  expect(screen.getByText(/from version 0\.5\.3 on/)).toBeInTheDocument();
  unmount();
  state.row = null;
  show('playtime');
  expect(screen.getByText('The logbook is not on.')).toBeInTheDocument();
});

it('playtime: bars, the 7/30/90 day summaries and the days played, newest first', () => {
  state.row = SOME_STATE;
  const dayAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  state.play = [
    { day: dayAgo(40), sessions: 1, seconds: 3600, longest: 3600 },
    { day: dayAgo(3), sessions: 2, seconds: 9000, longest: 5400 },
    { day: dayAgo(1), sessions: 1, seconds: 1800, longest: 1800 },
  ];
  show('playtime');
  expect(screen.getByRole('img', { name: 'Hours played per day' })).toBeInTheDocument();
  const [summary, daily] = screen.getAllByRole('table');
  const rows = within(summary).getAllByRole('row').slice(1);
  expect(within(rows[0]).getAllByRole('cell').map((c) => c.textContent)).toEqual([
    'Last 7 days', '3 h', '3', '2 of 7', '1 h 30 min', '1 h 30 min',
  ]);
  expect(within(rows[2]).getAllByRole('cell').slice(0, 4).map((c) => c.textContent)).toEqual([
    'Last 90 days', '4 h', '4', '3 of 90',
  ]);
  expect(within(daily).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
    dayAgo(1), dayAgo(3), dayAgo(40),
  ]);
});

it('ships: a pie and a table by boardings, someone else’s counted beside', () => {
  state.row = SOME_STATE;
  state.ships = [
    { ship: 'Argo MOLE', boardings: 6, borrowed: 0, last_at: '2026-12-13T10:00:00Z' },
    { ship: 'Anvil Liberator', boardings: 2, borrowed: 2, last_at: '2026-12-01T10:00:00Z' },
  ];
  show('ships');
  expect(screen.getByRole('img', { name: /boardings per ship/i })).toBeInTheDocument();
  const rows = screen.getAllByRole('row').slice(1);
  expect(within(rows[0]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', 'Argo MOLE', '6', '75%', '', '2026-12-13']);
  expect(within(rows[1]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2', 'Anvil Liberator', '2', '25%', '2', '2026-12-01']);
});

it('ships: a logbook with no boardings says so; no logbook says where it starts', () => {
  state.row = SOME_STATE;
  const { unmount } = show('ships');
  expect(screen.getByText('No ship boarded in the last 90 days.')).toBeInTheDocument();
  unmount();
  state.row = null;
  show('ships');
  expect(screen.getByText('The logbook is not on.')).toBeInTheDocument();
});

it('places: named by the place list, two codes with one name are one row', () => {
  state.row = SOME_STATE;
  state.places = [
    { code: 'RR_P6_LEO', arrivals: 5, last_at: '2026-12-13T10:00:00Z' },
    { code: '#111', arrivals: 2, last_at: '2026-12-10T10:00:00Z' },
    { code: '#222', arrivals: 2, last_at: '2026-12-12T10:00:00Z' },
    { code: 'Stanton1_Lorville', arrivals: 1, last_at: '2026-12-11T10:00:00Z' },
  ];
  show('places');
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell').slice(1, 3).map((c) => c.textContent))).toEqual([
    ['Ruin Station', '5'],
    ['Unknown place', '4'],
    ['Lorville', '1'],
  ]);
  expect(within(rows[1]).getAllByRole('cell').at(-1)).toHaveTextContent('2026-12-12');
});

it('ore: refined SCU per material, last 90 days by default and all time on the switch', async () => {
  state.yields = [
    { material_uuid: 'gold', yield_cscu: 400, captured_at: recent() },
    { material_uuid: 'iron', yield_cscu: 5000, captured_at: '2026-01-01T00:00:00Z' },
  ];
  show('ore');
  let rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell').slice(1, 3).map((c) => c.textContent))).toEqual([['Gold', '4']]);
  await userEvent.click(screen.getByRole('button', { name: 'All time' }));
  rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((r) => within(r).getAllByRole('cell').slice(1, 3).map((c) => c.textContent))).toEqual([
    ['Iron', '50'],
    ['Gold', '4'],
  ]);
});

it('earners: revenue per item with what the same item cost, and it works without a logbook', () => {
  const line = (over: object) => ({ material_uuid: null, item_uuid: null, quantity: 1, unit: 'scu', amount: null, ...over });
  state.trades = [
    { direction: 'sell', traded_at: recent(), lines: [line({ material_uuid: 'gold', quantity: 4, amount: 4000 })] },
    { direction: 'buy', traded_at: recent(), lines: [line({ material_uuid: 'gold', quantity: 1, amount: 900 })] },
    { direction: 'sell', traded_at: recent(), lines: [line({ item_uuid: 'gun', unit: 'count', amount: 1000 })] },
  ];
  show('earners');
  expect(screen.getByText(/revenue, not profit/i)).toBeInTheDocument();
  const rows = screen.getAllByRole('row').slice(1);
  expect(within(rows[0]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', 'Gold', '4 SCU', '4,000', '80%', '1 SCU', '900', '3,100']);
  expect(within(rows[1]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2', 'Karna Rifle', '1', '1,000', '20%', '—', '—', '1,000']);
});

it('raw data: lists events in words, and a filter asks again from the first page', async () => {
  state.row = SOME_STATE;
  state.total = 120;
  state.events = [
    { id: 2, occurred_at: '2026-12-13T03:40:00.000Z', kind: 'location', payload: { phase: 'arrived', code: 'RR_P6_LEO' } },
  ];
  show('events');
  expect(screen.getByText('Arrived at Ruin Station')).toBeInTheDocument();
  expect(screen.getByText('120 events')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Older' }));
  expect(state.asked.at(-1)).toMatchObject({ page: 1, kind: null });
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show events of kind' }), 'purchase');
  expect(state.asked.at(-1)).toMatchObject({ page: 0, kind: 'purchase', pageSize: 50 });
  await userEvent.click(screen.getByRole('button', { name: 'clear' }));
  expect(state.asked.at(-1)).toMatchObject({ page: 0, kind: null });
});

it('raw data: with nothing ever sent it says where the logbook starts', () => {
  show('events');
  expect(screen.getByText('The logbook is not on.')).toBeInTheDocument();
});
