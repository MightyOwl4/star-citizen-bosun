import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { HistoryView } from '@/pages/HistoryView';
import type { HistoryRow } from '@/lib/history';

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  id: 1,
  at: '2026-08-28T10:00:00Z',
  itemUuid: 'i1',
  name: 'Helix II',
  kind: 'stash',
  unit: 'count',
  quality: 822,
  locationUuid: 'l1',
  place: 'Everus Harbor',
  delta: -1,
  after: 1,
  channel: 'trade',
  ref: { kind: 'trade', id: 7 },
  note: null,
  ...over,
});

it('lists changes with channel chips and links, and the channel select narrows to write-offs', () => {
  render(
    <MemoryRouter>
      <HistoryView
        isPending={false}
        rows={[
          row({ id: 2, channel: 'lost', ref: null, note: 'ship blew up', delta: -1, after: null, place: 'aboard MOLE' }),
          row({ id: 1 }),
        ]}
      />
    </MemoryRouter>,
  );
  expect(screen.getByText('2 of 2 changes')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'trade #7' })).toHaveAttribute('href', '/trade/log');
  expect(screen.getByText('ship blew up')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('channel'), { target: { value: 'lost' } });
  expect(screen.getByText('1 of 2 changes')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'trade #7' })).toBeNull();
});

it('clicking an item narrows to it and the chip clears the filter', () => {
  render(
    <MemoryRouter>
      <HistoryView
        isPending={false}
        rows={[row({ id: 1 }), row({ id: 2, itemUuid: 'i2', name: 'Coda Pistol', channel: 'craft', ref: null })]}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Coda Pistol' }));
  expect(screen.getByText('1 of 2 changes')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Coda Pistol ✕' }));
  expect(screen.getByText('2 of 2 changes')).toBeInTheDocument();
});

it('032: the kind switch narrows to one shelf, clears on re-click, and SCU deltas carry the unit', () => {
  render(
    <MemoryRouter>
      <HistoryView
        isPending={false}
        rows={[
          row({ id: 1 }),
          row({ id: 2, itemUuid: null, name: 'Agricium', kind: 'material', unit: 'scu', delta: 1.25, after: 3, channel: 'added', ref: null }),
        ]}
      />
    </MemoryRouter>,
  );
  expect(screen.getByText(/1\.25 SCU/)).toBeInTheDocument();
  // material rows have no item to narrow on - plain text, not a button
  expect(screen.queryByRole('button', { name: 'Agricium' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'materials' }));
  expect(screen.getByText('1 of 2 changes')).toBeInTheDocument();
  expect(screen.queryByText('Helix II')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'materials' }));
  expect(screen.getByText('2 of 2 changes')).toBeInTheDocument();
});
