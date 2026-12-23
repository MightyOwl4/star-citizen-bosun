import { uexBracketFor } from '@/lib/quality';
import {
  assessHoldings,
  buildPriceBook,
  bundleLine,
  cargoPickValid,
  isBundleLine,
  lineAmount,
  filterTradeLog,
  peerAliases,
  planCargoDecrements,
  recordSellPayload,
  resolveBuyPrice,
  resolveSellPrice,
  tradeBalances,
  estimatePrice,
  nearestEstimate,
  representativeQualities,
  tradeSignal,
} from '@/lib/trade';
import type { HoldingRow, TransitCargoRow } from '@/types/materials';
import type { CommodityAvgRow, MarketEstimateRow, MarketPriceRow } from '@/types/trade';

const STILERON = 'aaaaaaaa-0000-4000-8000-000000000001';
const GEM_ITEM = 'bbbbbbbb-0000-4000-8000-000000000001';
const GEM_COMMODITY = 'bbbbbbbb-0000-4000-8000-000000000002';

const market = (partial: Partial<MarketPriceRow>): MarketPriceRow => ({
  item_uuid: STILERON, quality_tier: 2, operation: 'sell', listings_count: 10,
  price_avg: 800_000, price_avg_week: null, price_avg_month: 790_000,
  fetched_at: '', ...partial,
});

const commodityAvg: CommodityAvgRow = {
  uex_commodity_id: 5, commodity_uuid: STILERON, commodity_name: 'Stileron',
  price_buy_avg: null, price_sell_avg: 120_000, fetched_at: '',
};

function holding(partial: Partial<HoldingRow>): HoldingRow {
  return {
    id: 1, user_id: 'u', material_uuid: STILERON, item_uuid: null,
    location_uuid: 'loc', quality: 517, quantity: 2, unit: 'scu',
    recorded_build: 'b', updated_at: '', ...partial,
  };
}

describe('uexBracketFor', () => {
  it('maps quality values onto UEX brackets (not game tiers)', () => {
    expect(uexBracketFor(0)).toBe(0);
    expect(uexBracketFor(330)).toBe(1);
    expect(uexBracketFor(499)).toBe(1);
    expect(uexBracketFor(517)).toBe(2);
    expect(uexBracketFor(747)).toBe(4);
    expect(uexBracketFor(949)).toBe(6);
    // the game splits 950-998 / 999-1000; UEX merges them
    expect(uexBracketFor(964)).toBe(7);
    expect(uexBracketFor(1000)).toBe(7);
  });
});

describe('resolveSellPrice', () => {
  it('prefers a confident market bracket (30d window)', () => {
    const book = buildPriceBook([market({})], [commodityAvg]);
    const p = resolveSellPrice(book, [STILERON], 517);
    expect(p).toEqual({ unitPrice: 790_000, source: 'market', lowEvidence: false, reason: null });
  });

  it('falls back to the terminal baseline when the bracket is missing or weak', () => {
    const book = buildPriceBook(
      [market({ quality_tier: 7, listings_count: 1, price_avg_month: 5_000_000 })],
      [commodityAvg],
    );
    // missing bracket entirely
    expect(resolveSellPrice(book, [STILERON], 517)).toMatchObject({
      unitPrice: 120_000,
      source: 'terminal',
    });
    // weak market evidence loses to the terminal
    expect(resolveSellPrice(book, [STILERON], 1000)).toMatchObject({
      unitPrice: 120_000,
      source: 'terminal',
    });
  });

  it('buy prices resolve from the buy side of the book (wishlist, 015)', () => {
    const book = buildPriceBook(
      [
        market({}),
        market({ operation: 'buy', price_avg_month: 850_000 }),
      ],
      [{ ...commodityAvg, price_buy_avg: 130_000 }],
    );
    expect(resolveBuyPrice(book, [STILERON], 517)).toMatchObject({
      unitPrice: 850_000,
      source: 'market',
    });
    // terminals only ever SELL q500 stock: the terminal BUY baseline
    // serves that quality alone — any other bracket without market
    // offers is honestly unpriced, never a fictional terminal quote
    const kioskOnly = buildPriceBook([], [{ ...commodityAvg, price_buy_avg: 130_000 }]);
    expect(resolveBuyPrice(kioskOnly, [STILERON], 500)).toMatchObject({
      unitPrice: 130_000,
      source: 'terminal',
    });
    expect(resolveBuyPrice(kioskOnly, [STILERON], 964)).toMatchObject({
      unitPrice: null,
      source: null,
    });
    // the sell resolver is untouched by buy rows
    expect(resolveSellPrice(book, [STILERON], 517).unitPrice).toBe(790_000);
  });

  it("prefer: 'terminal' leads with the kiosk economy even over a confident market bracket", () => {
    const book = buildPriceBook([market({})], [commodityAvg]);
    expect(resolveSellPrice(book, [STILERON], 517, 'terminal')).toMatchObject({
      unitPrice: 120_000,
      source: 'terminal',
    });
    // no terminal price → the market bracket still serves
    const noTerminal = buildPriceBook([market({})], []);
    expect(resolveSellPrice(noTerminal, [STILERON], 517, 'terminal')).toMatchObject({
      unitPrice: 790_000,
      source: 'market',
    });
  });

  it('uses weak market evidence (flagged) only when no terminal price exists', () => {
    const book = buildPriceBook(
      [market({ item_uuid: GEM_COMMODITY, quality_tier: 7, listings_count: 1, price_avg_month: 88_900 })],
      [],
    );
    const p = resolveSellPrice(book, [GEM_ITEM, GEM_COMMODITY], 964);
    expect(p).toEqual({ unitPrice: 88_900, source: 'market', lowEvidence: true, reason: '1 listing' });
  });

  it('returns null when nothing is known', () => {
    const book = buildPriceBook([], []);
    expect(resolveSellPrice(book, [STILERON], 517).unitPrice).toBeNull();
  });
});

describe('assessHoldings', () => {
  it('values buckets across locations and sums the fleet total', () => {
    const book = buildPriceBook([market({})], [commodityAvg]);
    const holdings = [
      holding({ id: 1, quality: 517, quantity: 2 }),
      holding({ id: 2, quality: 517, quantity: 1, location_uuid: 'loc2' }),
      holding({ id: 3, quality: 330, quantity: 4 }), // no market bracket → terminal
    ];
    const { rows, totalValue } = assessHoldings(holdings, new Map(), book);
    expect(rows).toHaveLength(1);
    const [r] = rows;
    expect(r.totalQuantity).toBe(7);
    const q517 = r.buckets.find((b) => b.quality === 517)!;
    expect(q517.quantity).toBe(3);
    expect(q517.value).toBe(3 * 790_000);
    const q330 = r.buckets.find((b) => b.quality === 330)!;
    expect(q330.price.source).toBe('terminal');
    expect(q330.value).toBe(4 * 120_000);
    expect(totalValue).toBe(3 * 790_000 + 4 * 120_000);
    expect(r.hasUnpriced).toBe(false);
  });

  it('gems price via their commodity uuid; unpriced buckets are flagged', () => {
    const book = buildPriceBook(
      [market({ item_uuid: GEM_COMMODITY, quality_tier: 7, price_avg_month: 88_900 })],
      [],
    );
    const holdings = [
      holding({ id: 1, material_uuid: null, item_uuid: GEM_ITEM, unit: 'count', quality: 964, quantity: 12 }),
      holding({ id: 2, material_uuid: null, item_uuid: GEM_ITEM, unit: 'count', quality: 100, quantity: 3 }),
    ];
    const { rows, totalValue } = assessHoldings(
      holdings,
      new Map([[GEM_ITEM, GEM_COMMODITY]]),
      book,
    );
    const [r] = rows;
    expect(r.unit).toBe('count');
    expect(r.buckets.find((b) => b.quality === 964)!.value).toBe(12 * 88_900);
    expect(r.buckets.find((b) => b.quality === 100)!.value).toBeNull();
    expect(r.hasUnpriced).toBe(true);
    expect(totalValue).toBe(12 * 88_900);
  });

  it('Items-context stock (non-gem item rows) stays out of the assessment', () => {
    const book = buildPriceBook(
      [market({ item_uuid: 'crafted-item', quality_tier: 7, price_avg_month: 5_000 })],
      [],
    );
    const holdings = [
      holding({ id: 1, quality: 517, quantity: 2 }),
      // priced or not, a non-commodity item row has no materials-view
      // row to show its value on — it must not skew the grand total
      holding({ id: 2, material_uuid: null, item_uuid: 'crafted-item', unit: 'count', quality: 977, quantity: 10 }),
    ];
    const { rows, totalValue } = assessHoldings(holdings, new Map(), book);
    expect(rows).toHaveLength(1);
    expect(rows[0].subjectUuid).toBe(STILERON);
    expect(totalValue).toBe(rows[0].totalValue);
  });
});

describe('cargo picks', () => {
  const cargo = (partial: Partial<TransitCargoRow>): TransitCargoRow => ({
    id: 1, transit_id: 9, material_uuid: STILERON, item_uuid: null,
    quality: 517, quantity: 5, unit: 'scu', recorded_build: 'b', ...partial,
  });

  it('validates 0 < take ≤ carried', () => {
    expect(cargoPickValid({ cargo: cargo({}), take: 5 })).toBe(true);
    expect(cargoPickValid({ cargo: cargo({}), take: 5.01 })).toBe(false);
    expect(cargoPickValid({ cargo: cargo({}), take: 0 })).toBe(false);
  });

  it('plans partial subtraction; full take deletes', () => {
    expect(
      planCargoDecrements([
        { cargo: cargo({ id: 1, quantity: 5 }), take: 2 },
        { cargo: cargo({ id: 2, quantity: 5 }), take: 5 },
      ]),
    ).toEqual([
      { id: 1, quantity: 3 },
      { id: 2, quantity: null },
    ]);
  });
});

describe('lineAmount', () => {
  it('settles in whole aUEC', () => {
    expect(lineAmount(0.76, 790_000)).toBe(600_400);
    expect(lineAmount(3, 88_900)).toBe(266_700);
  });
});

describe('filterTradeLog', () => {
  const t = (partial: Record<string, unknown>) => ({
    facility: 'uex',
    traded_at: '2026-07-19T12:00:00Z',
    location_uuid: 'loc-lorville' as string | null,
    lines: [
      { material_uuid: STILERON, item_uuid: null },
      { material_uuid: null, item_uuid: GEM_ITEM },
    ],
    ...partial,
  });

  it('applies date range inclusively and channel', () => {
    const trades = [
      t({ traded_at: '2026-07-10T08:00:00' }),
      t({ traded_at: '2026-07-19T23:00:00' }),
      t({ traded_at: '2026-07-20T00:01:00' }),
      t({ facility: 'commodity' }),
    ];
    const got = filterTradeLog(trades, {
      from: '2026-07-19', to: '2026-07-19', facility: 'uex', subjects: [],
    });
    expect(got).toHaveLength(1);
  });

  it('a handle narrows to trades with that player: part of the name, case ignored (067)', () => {
    const trades = [
      t({ peer_handle: 'Mossy_Rock' }),
      t({ peer_handle: 'rockhound' }),
      t({ peer_handle: 'Other' }),
      t({ peer_handle: null }),
      t({}),
    ];
    const f = { from: null, to: null, facility: null, subjects: [] };
    expect(filterTradeLog(trades, { ...f, peer: 'ROCK' })).toHaveLength(2);
    expect(filterTradeLog(trades, { ...f, peer: 'mossy' })).toHaveLength(1);
    // nothing typed, or only spaces, is no filter
    expect(filterTradeLog(trades, { ...f, peer: '  ' })).toHaveLength(5);
    expect(filterTradeLog(trades, { ...f, peer: null })).toHaveLength(5);
  });

  it('direction narrows to bought or sold; absent means both (033)', () => {
    const trades = [t({ direction: 'buy' }), t({ direction: 'sell' }), t({ direction: 'sell' })];
    const base = { from: null, to: null, facility: null, subjects: [] };
    expect(filterTradeLog(trades, { ...base, direction: 'sell' })).toHaveLength(2);
    expect(filterTradeLog(trades, { ...base, direction: 'buy' })).toHaveLength(1);
    expect(filterTradeLog(trades, { ...base, direction: null })).toHaveLength(3);
    expect(filterTradeLog(trades, base)).toHaveLength(3);
  });

  it('resource filter keeps only matching lines of matching trades', () => {
    const trades = [
      t({}),
      t({ lines: [{ material_uuid: null, item_uuid: GEM_ITEM }] }),
    ];
    const got = filterTradeLog(trades, {
      from: null, to: null, facility: null, subjects: [STILERON],
    });
    expect(got).toHaveLength(1);
    expect(got[0].lines).toEqual([{ material_uuid: STILERON, item_uuid: null }]);
  });

  it('location filter: exact match only; transit sells (null) never match', () => {
    const trades = [
      t({}),
      t({ location_uuid: 'loc-area18' }),
      t({ location_uuid: null }), // drawn from a transit
    ];
    const got = filterTradeLog(trades, {
      from: null, to: null, facility: null, subjects: [], location: 'loc-lorville',
    });
    expect(got).toHaveLength(1);
    expect(got[0].location_uuid).toBe('loc-lorville');
    // absent/undefined location = no filtering
    expect(
      filterTradeLog(trades, { from: null, to: null, facility: null, subjects: [] }),
    ).toHaveLength(3);
  });
});

describe('peerAliases', () => {
  it('numbers distinct handles by first appearance, repeats keep their alias', () => {
    const m = peerAliases([
      { peer_handle: 'Xeno_Hauler' },
      { peer_handle: null },
      { peer_handle: 'OreBaron' },
      { peer_handle: 'Xeno_Hauler' },
    ]);
    expect(m.get('Xeno_Hauler')).toBe('Trader 1');
    expect(m.get('OreBaron')).toBe('Trader 2');
    expect(m.size).toBe(2);
  });

  it('empty ledger yields an empty map', () => {
    expect(peerAliases([]).size).toBe(0);
  });
});

describe('tradeBalances', () => {
  it('sells earn, buys spend, split per patch (encounter order)', () => {
    const { total, perPatch } = tradeBalances([
      { direction: 'sell', recorded_build: '4.9.0-LIVE.12232306', lines: [{ amount: 2_000_000 }, { amount: 500_000 }] },
      { direction: 'buy', recorded_build: '4.9.0-LIVE.12232306', lines: [{ amount: 300_000 }] },
      { direction: 'buy', recorded_build: '4.8.0', lines: [{ amount: 1_000_000 }] },
      { direction: 'sell', recorded_build: '', lines: [{ amount: 50_000 }] },
    ]);
    expect(total).toBe(1_250_000);
    expect(perPatch).toEqual([
      { patch: '4.9', balance: 2_200_000 },
      { patch: '4.8', balance: -1_000_000 },
      { patch: '(unknown)', balance: 50_000 },
    ]);
  });

  it('short wizard stamps and full build strings pool in one patch', () => {
    const { perPatch } = tradeBalances([
      { direction: 'sell', recorded_build: '4.10', lines: [{ amount: 100 }] },
      { direction: 'sell', recorded_build: '4.10.0-LIVE.99999999', lines: [{ amount: 200 }] },
    ]);
    expect(perPatch).toEqual([{ patch: '4.10', balance: 300 }]);
  });
});


describe('tradeSignal', () => {
  const prefs = { uexMinPremiumPct: 50, uexMinGainAuec: 1_000_000 };

  it('lights up on premium percentage', () => {
    // kiosk 120k, UEX 800k → +567% — the Stileron q500 case
    const book = buildPriceBook(
      [market({ quality_tier: 2, listings_count: 5, price_avg_month: 800_000 })],
      [commodityAvg],
    );
    const s = tradeSignal(2.15, 517, [STILERON], book, prefs);
    expect(s.kioskTotal).toBe(Math.round(2.15 * 120_000));
    expect(s.uexTotal).toBe(Math.round(2.15 * 800_000));
    expect(s.worth).toBe(true);
  });

  it('lights up on absolute gain despite a small premium', () => {
    // +25% premium fails the 50% bar, but 600 SCU × 30k = 18M gain
    const book = buildPriceBook(
      [market({ quality_tier: 1, listings_count: 5, price_avg_month: 150_000 })],
      [commodityAvg],
    );
    const s = tradeSignal(600, 517 - 100, [STILERON], book, prefs); // q417 → bracket 1
    expect(s.worth).toBe(true);
  });

  it('stays neutral below both bars; thin evidence flags but no longer mutes (024)', () => {
    // +20% on 1 SCU: 24k gain — "1 SCU… probably not"
    const small = buildPriceBook(
      [market({ quality_tier: 2, listings_count: 5, price_avg_month: 144_000 })],
      [commodityAvg],
    );
    const n = tradeSignal(1, 517, [STILERON], small, prefs);
    expect(n.worth).toBe(false);
    expect(n.unreliable).toBe(false);
    // huge premium on a single listing — green WITH the warning glyph
    const thin = buildPriceBook(
      [market({ quality_tier: 2, listings_count: 1, price_avg_month: 10_000_000 })],
      [commodityAvg],
    );
    const s = tradeSignal(5, 517, [STILERON], thin, prefs);
    expect(s.worth).toBe(true);
    expect(s.unreliable).toBe(true);
    expect(s.reason).toBe('1 listing');
    expect(s).toMatchObject({ kioskUnit: 120_000, uexUnit: 10_000_000, uexTotal: 50_000_000 });
  });
});

// ---- 024: Bosun's own estimates ----------------------------------------

const estimate = (partial: Partial<MarketEstimateRow>): MarketEstimateRow => ({
  commodity_uuid: STILERON,
  quality: 907,
  operation: 'sell',
  price_per_scu: 4_000_000,
  blend_window: 'week',
  n_reliable: 2,
  n_unclassified: 3,
  n_storefront: 1,
  n_sold_out: 0,
  n_excluded: 1,
  spread: 0.1,
  unreliable: false,
  reason: null,
  computed_on: '2026-08-23',
  benchmark: null,
  benchmark_days: 0,
  benchmark_patches: 0,
  lifetime_listings: 0,
  ...partial,
});

describe('estimates (024)', () => {
  it('an estimate beats the bracket average and carries its own flag', () => {
    const book = buildPriceBook(
      [market({ quality_tier: 6, listings_count: 9, price_avg_month: 9_000_000 })],
      [commodityAvg],
      [estimate({})],
    );
    expect(resolveSellPrice(book, [STILERON], 907)).toEqual({
      unitPrice: 4_000_000, source: 'market', lowEvidence: false, reason: null,
    });
    const flagged = buildPriceBook([], [commodityAvg], [
      estimate({ unreliable: true, reason: '2 listings · 1 storefront ignored' }),
    ]);
    expect(resolveSellPrice(flagged, [STILERON], 907)).toMatchObject({
      unitPrice: 4_000_000, lowEvidence: true, reason: '2 listings · 1 storefront ignored',
    });
  });

  it('answers a quality from the nearest estimate in the SAME UEX bracket', () => {
    const list = [
      estimate({ quality: 905, price_per_scu: 3_900_000 }),
      estimate({ quality: 907 }),
      estimate({ quality: 970, price_per_scu: 20_000_000 }),
    ];
    expect(nearestEstimate(list, 906)?.quality).toBe(907); // tie → higher
    expect(nearestEstimate(list, 930)?.quality).toBe(907);
    expect(nearestEstimate(list, 960)?.quality).toBe(970);
    expect(nearestEstimate(list, 850)).toBeNull(); // bracket 5 has none
    expect(nearestEstimate(list, null)).toBeNull();
    const book = buildPriceBook([], [commodityAvg], list);
    expect(resolveSellPrice(book, [STILERON], 1000).unitPrice).toBe(20_000_000);
  });

  it('064: a row names its unit and its price in it; an old row answers from the per-SCU column', () => {
    const piece = estimate({ quality: 901, unit: 'piece', unit_price: 80_000, price_per_scu: 80_000 });
    expect(estimatePrice(piece)).toBe(80_000);
    // the transitional mirror may be dropped: unit_price is the answer
    expect(estimatePrice({ ...piece, price_per_scu: null as unknown as number })).toBe(80_000);
    expect(estimatePrice(estimate({ unit_price: null }))).toBe(4_000_000);
    expect(estimatePrice(estimate({}))).toBe(4_000_000);
    const book = buildPriceBook([], [], [piece]);
    expect(resolveSellPrice(book, [STILERON], 901).unitPrice).toBe(80_000);
  });

  it('buy side reads the buy estimates', () => {
    const book = buildPriceBook([], [], [estimate({ operation: 'buy', price_per_scu: 5_000_000 })]);
    expect(resolveBuyPrice(book, [STILERON], 907).unitPrice).toBe(5_000_000);
    expect(resolveSellPrice(book, [STILERON], 907).unitPrice).toBeNull();
  });

  it('representativeQualities: estimates name the tier quality, bracket averages fill the rest', () => {
    const book = buildPriceBook(
      [market({ quality_tier: 7, listings_count: 4, price_avg_month: 1_000_000 })],
      [commodityAvg],
      [
        estimate({ quality: 905, n_reliable: 0, n_unclassified: 1 }),
        estimate({ quality: 907 }),
        estimate({ quality: 999, n_reliable: 0, n_unclassified: 2 }),
      ],
    );
    const rep = representativeQualities([STILERON], book);
    expect(rep.get(5)).toEqual({ quality: 907, fromEstimate: true }); // best evidence wins
    expect(rep.get(7)).toEqual({ quality: 999, fromEstimate: true });
    expect(rep.get(6)).toEqual({ quality: 998, fromEstimate: false }); // bracket 7 average
    expect(rep.get(2)).toBeUndefined();
  });
});

describe('bundle (047)', () => {
  const HOLDING = {
    id: 7, user_id: 'u', material_uuid: STILERON, item_uuid: null, location_uuid: 'loc',
    quality: 958, quantity: 1, unit: 'scu', recorded_build: '4.10', updated_at: '',
  } as unknown as HoldingRow;

  it('a bundle line has no subject; the builder rounds to whole aUEC', () => {
    expect(isBundleLine({ material_uuid: null, item_uuid: null })).toBe(true);
    expect(isBundleLine({ material_uuid: STILERON, item_uuid: null })).toBe(false);
    expect(bundleLine(9_500_000.4)).toEqual({
      material_uuid: null, item_uuid: null, quality: null, quantity: 1, unit: 'count',
      unit_price: 9_500_000, amount: 9_500_000,
    });
  });

  it('the resource filter keeps the bundle line with the goods it covered', () => {
    const bundle = { material_uuid: null, item_uuid: null };
    const trades = [
      {
        facility: 'uex', traded_at: '2026-12-04T12:00:00Z', location_uuid: 'loc' as string | null,
        lines: [{ material_uuid: STILERON, item_uuid: null }, { material_uuid: null, item_uuid: GEM_ITEM }, bundle],
      },
    ];
    const got = filterTradeLog(trades, { from: null, to: null, facility: null, subjects: [STILERON] });
    expect(got[0].lines).toEqual([{ material_uuid: STILERON, item_uuid: null }, bundle]);
    // a subject not in the deal: the bundle alone never matches
    expect(
      filterTradeLog(trades, { from: null, to: null, facility: null, subjects: ['nope'] }),
    ).toEqual([]);
  });

  it('balances count an unpriced line as nothing of its own', () => {
    const { total } = tradeBalances([
      { direction: 'sell', recorded_build: '4.10', lines: [{ amount: null }, { amount: null }, { amount: 40_000_000 }] },
    ]);
    expect(total).toBe(40_000_000);
  });

  it('recordSellPayload carries null unit prices and the bundle total only when given', () => {
    const head = { facility: 'uex' as const, peerHandle: 'p', locationUuid: 'loc', recordedBuild: '4.10' };
    const picks = [{ holding: HOLDING, take: 1, unitPrice: null }];
    expect(recordSellPayload(head, picks, 40_000_000)).toEqual({
      p_head: { facility: 'uex', peer_handle: 'p', location_uuid: 'loc', recorded_build: '4.10', bundle_total: 40_000_000 },
      p_lines: [{ holding_id: 7, quantity: 1, unit_price: null }],
    });
    expect(recordSellPayload(head, [{ holding: HOLDING, take: 1, unitPrice: 2 }]).p_head).not.toHaveProperty('bundle_total');
  });
});

describe('donations (068)', () => {
  const line = (over: Record<string, unknown>) => ({
    material_uuid: 'stileron' as string | null, item_uuid: null as string | null,
    quantity: 1, unit: 'scu' as const, amount: null as number | null, ...over,
  });
  const trades = [
    { direction: 'sell' as const, recorded_build: '5.0.0', lines: [line({ amount: 1000 })] },
    { direction: 'buy' as const, recorded_build: '5.0.0', lines: [line({ amount: 400 })] },
    {
      direction: 'donate' as const, recorded_build: '5.0.0',
      lines: [line({ quantity: 1.742 }), line({ material_uuid: null, unit: 'count', amount: 250_000 })],
    },
    { direction: 'donate' as const, recorded_build: '5.0.0', lines: [line({ quantity: 0.5 })] },
  ];

  it('a donation is no trade: the balance counts sells and buys only', async () => {
    const { tradeBalances } = await import('@/lib/trade');
    expect(tradeBalances(trades).total).toBe(600);
  });

  it('what was given away is told apart: money added up, goods counted per subject', async () => {
    const { donatedTotals } = await import('@/lib/trade');
    expect(donatedTotals(trades)).toEqual({
      count: 2,
      money: 250_000,
      goods: [{ key: 'stileron', subject: 'material', unit: 'scu', quantity: 2.242 }],
    });
    expect(donatedTotals(trades.slice(0, 2))).toEqual({ count: 0, money: 0, goods: [] });
  });

  it('the kind filter narrows to donations; the payload sends no price for a gift', async () => {
    const { filterTradeLog, recordSellPayload } = await import('@/lib/trade');
    const rows = trades.map((t, i) => ({
      ...t, id: i, facility: 'uex', traded_at: '2026-12-22T10:00:00Z', location_uuid: null,
    }));
    expect(
      filterTradeLog(rows, { from: null, to: null, facility: null, direction: 'donate', subjects: [] }).map((t) => t.id),
    ).toEqual([2, 3]);
    const p = recordSellPayload(
      { facility: 'direct', peerHandle: 'p', locationUuid: 'loc', recordedBuild: '5.0', donate: true },
      [{ holding: { id: 7 } as never, take: 1.5, unitPrice: 9 }],
      250_000,
    );
    expect(p.p_head).toMatchObject({ direction: 'donate', facility: 'direct', bundle_total: 250_000 });
    expect(p.p_lines).toEqual([{ holding_id: 7, quantity: 1.5, unit_price: null }]);
    const money = recordSellPayload(
      { facility: 'direct', peerHandle: '', locationUuid: null, recordedBuild: '5.0', donate: true }, [], 100,
    );
    expect(money.p_head.location_uuid).toBeNull();
    expect(money.p_lines).toEqual([]);
  });
});

describe('recordSellPayload: a sold set (070)', () => {
  const head = { facility: 'discord' as const, peerHandle: 'p', locationUuid: 'loc', recordedBuild: '5.0' };
  const pick = { holding: { id: 1 } as never, take: 1, unitPrice: null };
  it('names the set only beside a sale\'s bundle money', async () => {
    const { recordSellPayload } = await import('@/lib/trade');
    const set = { name: 'Woodland suit', count: 2 };
    expect(recordSellPayload(head, [pick], 5_000_000, set).p_head).toMatchObject({ bundle_total: 5_000_000, bundle_set: set });
    expect(recordSellPayload(head, [pick], null, set).p_head).not.toHaveProperty('bundle_set');
    expect(recordSellPayload({ ...head, donate: true }, [pick], 1000, set).p_head).not.toHaveProperty('bundle_set');
    expect(recordSellPayload(head, [pick], 1000).p_head).not.toHaveProperty('bundle_set');
  });
});
