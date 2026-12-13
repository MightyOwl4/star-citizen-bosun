/**
 * 058: the trade dialog opened from a pending action — the logbook's
 * commodity trade seeds the form, the stock singles the quality out,
 * and the saved trade remembers its event and the deal's own time.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { TradeDialog, type TradePrefill } from '@/pages/TradeDialog';
import { buildPriceBook } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';
import type { LocationRow, MaterialRow } from '@/types/crafting';

const sellSpy = vi.fn().mockResolvedValue(undefined);
const buySpy = vi.fn().mockResolvedValue(undefined);
const onlySpy = vi.fn();
vi.mock('@/lib/api/trade', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordSell: () => ({ mutateAsync: sellSpy }),
  useRecordBuy: () => ({ mutateAsync: buySpy }),
  useRecordSellOnly: () => ({ mutate: onlySpy, isPending: false, error: null }),
}));
vi.mock('@/lib/api/stashSets', () => ({ useStashSets: () => ({ data: [] }) }));
vi.mock('@/components/LocationPicker/LocationPicker', () => ({
  LocationPicker: ({ picked, placeholder }: { picked: LocationRow | null; placeholder: string }) => (
    <button>{picked ? picked.name : placeholder}</button>
  ),
}));

const LORVILLE = { uuid: 'l-lorville', name: 'Lorville' } as LocationRow;
const EVERUS = { uuid: 'l-everus', name: 'Everus Harbor' } as LocationRow;
const STIL = { uuid: 'm-stil', name: 'Stileron (Metal)', kind: 'refined', unit: 'scu', category: 'Metal' } as MaterialRow;

const holding = (id: number, location: LocationRow, quality: number, quantity: number): HoldingRow =>
  ({
    id, user_id: 'u', material_uuid: STIL.uuid, item_uuid: null, location_uuid: location.uuid,
    quality, quantity, unit: 'scu', recorded_build: null, updated_at: '',
  }) as unknown as HoldingRow;

const SALE: TradePrefill = {
  kind: 'commodity',
  counterparty: null,
  mode: 'sell',
  eventId: 9,
  at: '2026-12-13T11:43:47.986Z',
  materialUuid: STIL.uuid,
  scu: 72,
  unitPrice: 140400,
  total: 10108800,
  locationUuid: LORVILLE.uuid,
  placeLabel: 'Lorville',
};

function mount(prefill: TradePrefill, holdings: HoldingRow[]) {
  render(
    <TradeDialog
      initialMode={prefill.mode}
      prefill={prefill}
      holdings={holdings}
      transits={[]}
      storageLocations={[LORVILLE, EVERUS]}
      locationsByUuid={new Map([LORVILLE, EVERUS].map((l) => [l.uuid, l]))}
      materials={[STIL]}
      resources={[STIL]}
      commodityMaterials={[]}
      pieceUuids={new Set()}
      materialsByUuid={new Map([[STIL.uuid, STIL]])}
      itemsByUuid={new Map()}
      commodityByItem={new Map()}
      allTiers={[]}
      book={buildPriceBook([], [], [])}
      recordedBuild="4.10"
      onClose={() => {}}
    />,
  );
}

beforeEach(() => {
  sellSpy.mockClear();
  buySpy.mockClear();
  onlySpy.mockClear();
});

it('sell: the one quality with enough stock is filled in as a suggestion and saves tied to the event', async () => {
  mount(SALE, [holding(1, LORVILLE, 330, 72), holding(2, LORVILLE, 610, 8)]);
  expect(screen.getByRole('note')).toHaveTextContent(
    'From your logbook · 2026-12-13 11:43 UTC — sold 72 SCU of Stileron for 10,108,800 aUEC (140,400/SCU) at Lorville.',
  );
  expect(screen.getByRole('note')).toHaveTextContent(
    'Quality 330 is filled in — suggested: the only quality you hold enough of. Change it if it was another.',
  );
  fireEvent.click(screen.getByRole('button', { name: /Sell 1 line/ }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalledTimes(1));
  const sent = sellSpy.mock.calls[0][0];
  expect(sent).toMatchObject({
    facility: 'commodity',
    source: 'location',
    locationUuid: LORVILLE.uuid,
    fromLogbook: { eventId: 9, tradedAt: SALE.at },
  });
  expect(sent.picks).toHaveLength(1);
  expect(sent.picks[0]).toMatchObject({ holding: { id: 1 }, take: 72, unitPrice: 140400 });
});

it('sell: two qualities could cover it — nothing is filled, the player is told which', () => {
  mount(SALE, [holding(1, LORVILLE, 330, 72), holding(2, LORVILLE, 610, 90)]);
  expect(screen.getByRole('note')).toHaveTextContent('It could be quality 610 or 330 — fill the row you sold.');
  expect(screen.queryByRole('button', { name: /Sell 1 line/ })).toBeNull();
});

it('sell: stock recorded at another place is found and said so', () => {
  mount(SALE, [holding(1, EVERUS, 330, 80)]);
  expect(screen.getByRole('note')).toHaveTextContent("recorded at Everus Harbor, not at the terminal's place");
  expect(screen.getByRole('button', { name: /Sell 1 line/ })).toBeInTheDocument();
});

it('sell: nothing in Materials — the trade alone can be recorded, with the quality the player gives', () => {
  mount(SALE, []);
  expect(screen.getByRole('note')).toHaveTextContent('Materials holds no Stileron here.');
  fireEvent.change(screen.getByLabelText('Quality sold (optional)'), { target: { value: '330' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record without drawing stock' }));
  expect(onlySpy.mock.calls[0][0]).toEqual({
    locationUuid: LORVILLE.uuid,
    materialUuid: STIL.uuid,
    quality: 330,
    scu: 72,
    unitPrice: 140400,
    recordedBuild: '4.10',
    fromLogbook: { eventId: 9, tradedAt: SALE.at },
  });
});

it('buy: the line is filled at quality 0 with the total, landing at the place', async () => {
  mount({ ...SALE, mode: 'buy', scu: 4, unitPrice: 300, total: 1200 }, []);
  expect(screen.getByRole('note')).toHaveTextContent('bought 4 SCU of Stileron for 1,200 aUEC (300/SCU) at Lorville.');
  fireEvent.click(screen.getByRole('button', { name: /^Buy 1 line/ }));
  await vi.waitFor(() => expect(buySpy).toHaveBeenCalledTimes(1));
  expect(buySpy.mock.calls[0][0]).toMatchObject({
    facility: 'commodity',
    destination: { kind: 'location', locationUuid: LORVILLE.uuid },
    lines: [{ material_uuid: STIL.uuid, quality: 0, quantity: 4, unit: 'scu', unitPrice: 300 }],
    fromLogbook: { eventId: 9, tradedAt: SALE.at },
  });
});

const PAID: TradePrefill = {
  kind: 'player',
  mode: 'sell',
  eventId: 20,
  at: '2026-12-13T01:48:00.000Z',
  materialUuid: null,
  scu: null,
  unitPrice: null,
  total: 5000000,
  counterparty: 'SomeTrader',
  locationUuid: EVERUS.uuid,
  placeLabel: 'Everus Harbor',
};

it('player sale: opens on UEX at the place; the amount lands on the first line; an empty handle is the IGN', async () => {
  mount(PAID, [holding(1, EVERUS, 330, 12)]);
  expect(screen.getByRole('note')).toHaveTextContent(
    'From your logbook · 2026-12-13 01:48 UTC — received 5,000,000 aUEC from SomeTrader at Everus Harbor.',
  );
  expect(screen.getByPlaceholderText('UEX handle (empty = SomeTrader)')).toBeInTheDocument();
  // the full stock of the one row
  fireEvent.click(screen.getByRole('button', { name: '12 SCU' }));
  fireEvent.click(screen.getByRole('button', { name: /Sell 1 line/ }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalledTimes(1));
  const sent = sellSpy.mock.calls[0][0];
  expect(sent).toMatchObject({
    facility: 'uex',
    peerHandle: 'SomeTrader',
    locationUuid: EVERUS.uuid,
    fromLogbook: { eventId: 20, tradedAt: PAID.at, peerIgn: 'SomeTrader' },
  });
  expect(sent.picks[0].take).toBe(12);
  expect(Math.round(sent.picks[0].unitPrice * 12)).toBe(5000000);
});

it('player sale on Discord: a typed handle is kept, an empty one stays empty, the IGN rides along either way', async () => {
  mount(PAID, [holding(1, EVERUS, 330, 12)]);
  fireEvent.click(screen.getByRole('button', { name: 'discord' }));
  fireEvent.click(screen.getByRole('button', { name: '12 SCU' }));
  fireEvent.click(screen.getByRole('button', { name: /Sell 1 line/ }));
  await vi.waitFor(() => expect(sellSpy).toHaveBeenCalledTimes(1));
  expect(sellSpy.mock.calls[0][0]).toMatchObject({
    facility: 'discord',
    peerHandle: '',
    fromLogbook: { peerIgn: 'SomeTrader' },
  });
});
