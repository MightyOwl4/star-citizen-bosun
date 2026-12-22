import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { PendingActions } from '@/components/PendingActions/PendingActions';
import type { PendingTrade } from '@/lib/api/pendingActions';

const state = vi.hoisted(() => ({
  pending: [] as PendingTrade[],
  dismissed: [] as PendingTrade[],
  dismiss: vi.fn(),
  opened: [] as unknown[],
}));

vi.mock('@/lib/api/pendingActions', () => ({
  usePendingActions: () => ({ pending: state.pending, dismissed: state.dismissed }),
  useDismissPendingAction: () => ({ mutate: state.dismiss, isPending: false, error: null }),
}));
vi.mock('@/lib/api/logbook', () => ({ usePlaceNames: () => ({ data: { Stanton1_Lorville: 'Lorville' } }) }));
vi.mock('@/lib/api/crafting', () => ({
  useMaterials: () => ({ data: [{ uuid: 'stil', name: 'Stileron (Metal)' }] }),
}));
vi.mock('@/app/gameVersion', () => ({ useGameVersion: () => ({ selected: { id: 7 } }) }));
vi.mock('@/pages/PendingTradeDialog', () => ({
  PendingTradeDialog: (props: { action: PendingTrade; placeLabel: string }) => {
    state.opened.push(props);
    return <div>trade form for {props.action.eventId}</div>;
  },
}));

const sale: PendingTrade = {
  eventIds: [9],
  kind: 'commodity',
  counterparty: null,
  eventId: 9,
  at: '2026-12-13T11:43:47.986Z',
  direction: 'sell',
  materialUuid: 'stil',
  scu: 72,
  total: 10108800,
  unitPrice: 140400,
  shop: 'SCShop_CommEx_Transfers_Lorville',
  placeCode: 'Stanton1_Lorville',
  locationUuid: 'loc-lorville',
};

beforeEach(() => {
  state.pending = [];
  state.dismissed = [];
  state.dismiss.mockReset();
  state.opened = [];
});

it('the header shows nothing when nothing is pending — even with dismissed ones', () => {
  state.dismissed = [sale];
  const { container } = render(<PendingActions variant="chip" />);
  expect(container).toBeEmptyDOMElement();
});

it('a count opens the list; Record opens the trade form, Dismiss dismisses', async () => {
  state.pending = [sale, { ...sale, eventId: 10, direction: 'buy', scu: 4, total: 1200, placeCode: null }];
  render(<PendingActions variant="chip" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '2 pending' }));
  expect(screen.getByText('Sold 72 SCU of Stileron for 10,108,800 aUEC')).toBeInTheDocument();
  expect(screen.getByText('Lorville · 12-13 11:43 UTC')).toBeInTheDocument();
  // an untied place falls back to the terminal's own name
  expect(screen.getByText('Bought 4 SCU of Stileron for 1,200 aUEC')).toBeInTheDocument();
  expect(screen.getByText('SCShop CommEx Transfers Lorville · 12-13 11:43 UTC')).toBeInTheDocument();

  await userEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[1]);
  expect(state.dismiss).toHaveBeenCalledWith({ eventIds: [9] });

  await userEvent.click(screen.getAllByRole('button', { name: 'Record…' })[0]);
  expect(screen.getByText('trade form for 9')).toBeInTheDocument();
  expect(state.opened[0]).toMatchObject({ action: { eventId: 9 }, placeLabel: 'Lorville' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); // the list got out of the way
});

it('the Trade page line keeps dismissed ones reachable and restores them', async () => {
  state.dismissed = [sale];
  render(<PendingActions variant="line" />);
  await userEvent.click(screen.getByRole('button', { name: '0 pending from the logbook · 1 dismissed' }));
  expect(screen.getByText('Nothing pending.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show dismissed (1)' }));
  await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
  expect(state.dismiss).toHaveBeenCalledWith({ eventIds: [9], restore: true });
});

it('money between players is offered as a sale or a purchase, or as not a trade', async () => {
  const paid: PendingTrade = {
    ...sale, kind: 'player', eventId: 20, eventIds: [20, 21, 22], total: 70000000, counterparty: 'SomeTrader',
    materialUuid: null, scu: null, unitPrice: null, shop: '', placeCode: null, locationUuid: null,
  };
  state.pending = [paid, { ...paid, eventId: 30, eventIds: [30], total: 5000000, direction: 'buy', counterparty: null }];
  render(<PendingActions variant="chip" />);
  await userEvent.click(screen.getByRole('button', { name: '2 pending' }));
  expect(screen.getByText('Received 70,000,000 aUEC from SomeTrader in 3 transfers')).toBeInTheDocument();
  expect(screen.getByText('Sent 5,000,000 aUEC')).toBeInTheDocument();
  expect(screen.getAllByText('an unknown place · 12-13 11:43 UTC')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Record purchase…' })).toBeInTheDocument();
  await userEvent.click(screen.getAllByRole('button', { name: 'Not a trade' })[0]);
  expect(state.dismiss).toHaveBeenCalledWith({ eventIds: [20, 21, 22] });
  await userEvent.click(screen.getByRole('button', { name: 'Record sale…' }));
  expect(state.opened[0]).toMatchObject({ action: { eventId: 20, kind: 'player' } });
});

it('money SENT to a player has a third answer: record it as a donation (068)', async () => {
  const sent: PendingTrade = {
    ...sale, kind: 'player', direction: 'buy', eventId: 40, eventIds: [40], total: 250000, counterparty: 'SomeFriend',
    materialUuid: null, scu: null, unitPrice: null, shop: '', placeCode: null, locationUuid: null,
  };
  state.opened.length = 0;
  state.pending = [sent, { ...sent, eventId: 41, eventIds: [41], direction: 'sell' }, sale];
  render(<PendingActions variant="chip" />);
  await userEvent.click(screen.getByRole('button', { name: '3 pending' }));
  // only the one sent: money received and a kiosk deal are never a gift given
  expect(screen.getAllByRole('button', { name: 'Record donation…' })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Record donation…' }));
  expect(state.opened[0]).toMatchObject({ action: { eventId: 40 }, donate: true });
});
