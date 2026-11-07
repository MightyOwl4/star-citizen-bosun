import { describe, expect, it } from 'vitest';
import {
  benchmark,
  classifyListing,
  estimate,
  dailyStats,
  mapHistoryRows,
  mapListingRows,
  modalCategoryByItem,
  parseQuantityScu,
  patchInfoFrom,
  profileSellers,
  runMarketDay,
  titleLooksCrossTagged,
  escapeRegExp,
  weightedQuantile,
  type DailyStatRow,
  type FetchedListing,
  type ListingRow,
  type Observation,
  type SnapshotRow,
} from '../src/market.ts';

const IRON = 'aaaaaaaa-0000-4000-8000-000000000001';
const ITEM = 5918;
const TODAY = '2026-08-23';
const uuidByItem = new Map([[ITEM, IRON]]);

function listing(partial: Partial<FetchedListing> & { id_listing: number }): FetchedListing {
  return {
    uex_item_id: ITEM,
    commodity_uuid: IRON,
    id_category: 36,
    user_username: 'miner',
    operation: 'sell',
    unit: 'scu',
    title: 'Iron 907Q',
    description: null,
    quality: 907,
    price: 4_000_000,
    price_old: null,
    is_sold_out: false,
    availability: null,
    date_added: '2026-08-20T10:00:00.000Z',
    date_expiration: '2026-10-20T10:00:00.000Z',
    ...partial,
  };
}

function stored(partial: Partial<ListingRow> & { id_listing: number }): ListingRow {
  return {
    ...listing(partial),
    first_seen: '2026-08-20',
    last_seen: '2026-08-22',
    sold_out_on: null,
    qty_scu: null,
    price_per_scu: null,
    per_scu_explicit: false,
    reliability: 'unclassified',
    reason: null,
    ...partial,
  };
}

function snap(partial: Partial<SnapshotRow> & { uex_history_id: number; id_listing: number; seen_on: string }): SnapshotRow {
  return {
    uex_item_id: ITEM,
    commodity_uuid: IRON,
    operation: 'sell',
    unit: 'scu',
    currency: 'UEC',
    quality: 907,
    price: 4_000_000,
    game_version: '4.9',
    star_system_code: 'ST',
    ...partial,
  };
}

const obs = (id: number, seen_on: string, price: number, qty: number | null = null): Observation => ({
  id_listing: id,
  seen_on,
  price,
  qty_scu: qty,
  is_sold_out: false,
});

const ctx = (over: Partial<Parameters<typeof classifyListing>[2]> = {}) => ({
  today: TODAY,
  flaggedSellers: new Set<string>(),
  referencePerScu: () => 4_000_000,
  materialNameByUuid: new Map([[IRON, 'Iron (Metal)']]),
  commodityCategories: new Set([36, 87]),
  patch: patchInfoFrom([{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }]),
  gone: false,
  ...over,
});

describe('mapping', () => {
  it('maps history rows to day snapshots and resolves the material', () => {
    const rows = mapHistoryRows(
      [
        // prices arrive as STRINGS; date_added is the 00:09 UTC snapshot
        { id: 595040, id_item: ITEM, id_listing: 900470, operation: 'sell', price: '20000000',
          unit: 'scu', currency: 'UEC', quality: 970, quality_tier: 7, game_version: '4.9',
          date_added: 1787425792, date_removed: 0, star_system_code: 'PY' },
        { id: 1, id_item: ITEM, id_listing: 2, operation: 'nope', price: '1' }, // bad op — dropped
      ],
      uuidByItem,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ commodity_uuid: IRON, price: 20_000_000, quality: 970, seen_on: '2026-08-22' });
  });

  it('maps listings with the sold-out flag and expiry', () => {
    const rows = mapListingRows(
      [{ id: 900930, id_item: ITEM, id_category: 36, operation: 'sell', unit: 'unit',
        title: 'Iron 2SCU 874Q', description: 'Selling 2SCU', price: '1500000', price_old: '0',
        is_sold_out: 1, quality: null, date_added: 1787382785, date_expiration: 1792566785,
        user_username: 'Lonehauler' }],
      uuidByItem,
    );
    expect(rows[0]).toMatchObject({ id_listing: 900930, is_sold_out: true, user_username: 'Lonehauler', quality: null });
    expect(rows[0].date_expiration).toBe('2026-10-21T07:13:05.000Z');
  });
});

describe('parseQuantityScu', () => {
  it('reads fractional SCU from title or description, comma decimals too', () => {
    expect(parseQuantityScu('Iron 970Q', '0.655 SCU 970Q Iron 7 million').qty).toBe(0.655);
    expect(parseQuantityScu('Iron 1,7 SCU', null).qty).toBe(1.7);
    expect(parseQuantityScu('Iron\t907\t1.208scus', null).qty).toBe(1.208);
    expect(parseQuantityScu('Iron 874Q', '7 SCU AVAILABLE').qty).toBe(7);
    expect(parseQuantityScu('Iron 874Q', 'negotiable').qty).toBeNull();
  });
  it('spots explicit per-SCU pricing', () => {
    expect(parseQuantityScu('Iron Q970', '30m per scu').perScu).toBe(true);
    expect(parseQuantityScu('[WTS] 907q Iron 4.5mil per SCU', null).perScu).toBe(true);
    expect(parseQuantityScu('Iron 874q - 150K/scu', null).perScu).toBe(true);
    expect(parseQuantityScu('Iron 907q 2scu Total', null).perScu).toBe(false);
  });
});

describe('titleLooksCrossTagged', () => {
  it('flags crafted gear riding the material name', () => {
    expect(titleLooksCrossTagged('Heavy Armor Set 853 Taranite', 'Taranite')).toBe(true);
    expect(titleLooksCrossTagged('CQ7 crafted 907 iron 896 others', 'Iron (Metal)')).toBe(true);
  });
  it('lets chatty honest titles through', () => {
    for (const t of [
      'WTS iron 970Q | 2 SCU in Stock',
      'Iron 874Q (variety of boxes)',
      'WTS Q710 Iron (1M aUEC / SCU)',
      'Iron 874q 2.298scu. Payment up front.',
      'Iron (874 Quality) Multiple SCUs',
      'Taranite 853q (various weight)',
    ]) expect(titleLooksCrossTagged(t, 'Iron (Metal)'), t).toBe(false);
  });
});

describe('classifyListing — the filter order', () => {
  const base = { first_seen: '2026-08-20', sold_out_on: null as string | null };

  it('sold-out beats everything', () => {
    const c = classifyListing({ ...listing({ id_listing: 1, is_sold_out: true }), ...base }, [], ctx());
    expect(c).toMatchObject({ reliability: 'unreliable', reason: 'sold_out' });
  });
  it('storefront sellers are excluded as accounts', () => {
    const c = classifyListing({ ...listing({ id_listing: 1, user_username: 'bigstore' }), ...base }, [],
      ctx({ flaggedSellers: new Set(['bigstore']) }));
    expect(c.reason).toBe('storefront');
  });
  it('off-category listings and equipment titles are cross-tagged', () => {
    expect(classifyListing({ ...listing({ id_listing: 1, id_category: 1 }), ...base }, [], ctx()).reason).toBe('cross_tagged');
    // gems live in their own UEX category — the item's modal category is the norm, not 36
    expect(classifyListing({ ...listing({ id_listing: 1, id_category: 87 }), ...base }, [], ctx()).reason).toBeNull();
    expect(modalCategoryByItem([
      { uex_item_id: 1, id_category: 87 }, { uex_item_id: 1, id_category: 87 }, { uex_item_id: 1, id_category: 1 },
      { uex_item_id: 2, id_category: null },
    ])).toEqual(new Map([[1, 87]]));
    expect(classifyListing({ ...listing({ id_listing: 1, title: 'Geist Armor Set 853 Iron' }), ...base }, [], ctx()).reason).toBe('cross_tagged');
  });
  it('lot rows normalise via announced SCU and the sanity band', () => {
    const ok = classifyListing({ ...listing({ id_listing: 1, unit: 'unit', title: 'Iron 907Q', description: '2 SCU for 8m', price: 8_000_000 }), ...base }, [], ctx());
    expect(ok).toMatchObject({ reliability: 'unclassified', qty_scu: 2, price_per_scu: 4_000_000 });
    const noQty = classifyListing({ ...listing({ id_listing: 2, unit: 'unit', title: 'Iron 907Q' }), ...base }, [], ctx());
    expect(noQty).toMatchObject({ reliability: 'unreliable', reason: 'unpriceable', price_per_scu: null });
    // 0.023 SCU at 3M "per unit" → 130M/SCU: outside [0.25×, 4×] of the 4M reference
    const absurd = classifyListing({ ...listing({ id_listing: 3, unit: 'unit', title: 'Iron 907Q 0.023 SCU', price: 3_000_000 }), ...base }, [], ctx());
    expect(absurd.reason).toBe('unpriceable');
    const explicit = classifyListing({ ...listing({ id_listing: 4, unit: 'unit', title: 'Iron Q970', description: '30m per scu', price: 30_000_000 }), ...base }, [],
      ctx({ referencePerScu: () => 20_000_000 }));
    expect(explicit).toMatchObject({ per_scu_explicit: true, price_per_scu: 30_000_000 });
  });
  it('flat long-lived and patch-spanning listings are placeholders', () => {
    const trail = Array.from({ length: 21 }, (_, i) => obs(1, `2026-08-${String(2 + i).padStart(2, '0')}`, 8_000_000));
    const flat = classifyListing({ ...listing({ id_listing: 1 }), first_seen: '2026-08-02', sold_out_on: null }, trail, ctx());
    expect(flat.reason).toBe('placeholder');
    const span = classifyListing({ ...listing({ id_listing: 2 }), first_seen: '2026-07-18', sold_out_on: null },
      [obs(2, '2026-07-18', 5_000_000), obs(2, '2026-07-21', 5_000_000)], ctx());
    expect(span.reason).toBe('placeholder');
  });
  it('reliable signals: quantity change either way, quick sale, price cut', () => {
    const up = classifyListing({ ...listing({ id_listing: 1 }), ...base }, [obs(1, '2026-08-21', 4e6, 1), obs(1, '2026-08-23', 4e6, 3)], ctx());
    expect(up.reason).toBe('qty_turnover');
    const down = classifyListing({ ...listing({ id_listing: 1 }), ...base }, [obs(1, '2026-08-21', 4e6, 3), obs(1, '2026-08-23', 4e6, 1)], ctx());
    expect(down.reason).toBe('qty_turnover');
    const gone = classifyListing({ ...listing({ id_listing: 2 }), ...base }, [obs(2, '2026-08-21', 4e6)], ctx({ gone: true }));
    expect(gone).toMatchObject({ reliability: 'reliable', reason: 'quick_sale' });
    const cut = classifyListing({ ...listing({ id_listing: 3 }), ...base }, [obs(3, '2026-08-21', 6e6), obs(3, '2026-08-23', 4e6)], ctx());
    expect(cut.reason).toBe('price_cut');
    const rise = classifyListing({ ...listing({ id_listing: 3 }), ...base }, [obs(3, '2026-08-21', 3e6), obs(3, '2026-08-23', 4e6)], ctx());
    expect(rise).toMatchObject({ reliability: 'unclassified', reason: null });
  });
  it('an scu row outside the band keeps its price but earns no bonus; a joke ask is unpriceable', () => {
    const c = classifyListing({ ...listing({ id_listing: 1, price: 30_000_000 }), ...base }, [obs(1, '2026-08-21', 5e7), obs(1, '2026-08-23', 3e7)], ctx());
    expect(c).toMatchObject({ reliability: 'unclassified', price_per_scu: 30_000_000 });
    // 1B/SCU against a 4M bracket reference: 250× — nobody means that
    const joke = classifyListing({ ...listing({ id_listing: 2, price: 1_000_000_000 }), ...base }, [], ctx());
    expect(joke).toMatchObject({ reliability: 'unreliable', reason: 'unpriceable' });
  });
});

describe('profileSellers', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    ({ ...listing({ id_listing: 100 + i, user_username: 'shop', uex_item_id: 1000 + (i % 6), is_sold_out: i < 11 }), first_seen: '2026-08-01', last_seen: TODAY }));
  const one = { ...listing({ id_listing: 1, user_username: 'miner' }), first_seen: '2026-08-20', last_seen: TODAY };

  it('flags many-items-many-listings and bulk sold-out habits', () => {
    const rows = profileSellers([...many, one], new Map(), patchInfoFrom([]), { allow: [], deny: [] }, TODAY);
    const shop = rows.find((r) => r.user_username === 'shop')!;
    expect(shop).toMatchObject({ items: 6, listings: 12, flagged_auto: true, flagged_manual: null });
    expect(shop.sold_out_share).toBeCloseTo(11 / 12, 3);
    expect(rows.find((r) => r.user_username === 'miner')!.flagged_auto).toBe(false);
  });
  it('the curated list wins either way, case-insensitively', () => {
    const rows = profileSellers([...many, one], new Map(), patchInfoFrom([]), { allow: ['Shop'], deny: ['MINER'] }, TODAY);
    expect(rows.find((r) => r.user_username === 'shop')!.flagged_manual).toBe(false);
    expect(rows.find((r) => r.user_username === 'miner')!.flagged_manual).toBe(true);
  });
});

describe('statistics', () => {
  it('weighted quantiles', () => {
    const pts = [{ v: 1, w: 1 }, { v: 2, w: 1 }, { v: 100, w: 0 }, { v: 3, w: 1 }];
    expect(weightedQuantile(pts, 0.5)).toBe(2);
    expect(weightedQuantile([{ v: 10, w: 3 }, { v: 1, w: 1 }], 0.5)).toBe(10);
  });

  it('daily stats drop excluded listings and count them', () => {
    const byId = new Map<number, ListingRow>([
      [1, stored({ id_listing: 1, reliability: 'unreliable', reason: 'storefront' })],
      [2, stored({ id_listing: 2, reliability: 'reliable', reason: 'price_cut' })],
    ]);
    const rows = dailyStats([
      snap({ uex_history_id: 1, id_listing: 1, seen_on: TODAY, price: 10_000_000 }),
      snap({ uex_history_id: 2, id_listing: 2, seen_on: TODAY, price: 4_000_000 }),
      snap({ uex_history_id: 3, id_listing: 3, seen_on: TODAY, price: 5_000_000 }), // no listing: unclassified scu row
      snap({ uex_history_id: 4, id_listing: 4, seen_on: TODAY, unit: 'unit', price: 5 }), // no listing, lot: unpriceable
    ], byId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ median: 4_000_000, price_max: 5_000_000, n_reliable: 1, n_unclassified: 1, n_excluded: 2 });
  });

  it('orphan snapshots meet the wide band through the bracket reference', () => {
    const rows = dailyStats([
      snap({ uex_history_id: 1, id_listing: 9, seen_on: TODAY, unit: 'cscu', price: 10_000_000 }), // 10M per cSCU = 1B/SCU
      snap({ uex_history_id: 2, id_listing: 8, seen_on: TODAY, price: 4_000_000 }),
    ], new Map(), () => 4_000_000);
    expect(rows[0]).toMatchObject({ median: 4_000_000, n_unclassified: 1, n_excluded: 1 });
  });

  it('the sold-out cut-off keeps pre-flip days; a quick flip makes them reliable', () => {
    const byId = new Map<number, ListingRow>([
      [1, stored({ id_listing: 1, first_seen: '2026-08-20', sold_out_on: '2026-08-23', is_sold_out: true, reliability: 'unreliable', reason: 'sold_out' })],
    ]);
    const rows = dailyStats([
      snap({ uex_history_id: 1, id_listing: 1, seen_on: '2026-08-22', price: 4_000_000 }),
      snap({ uex_history_id: 2, id_listing: 1, seen_on: '2026-08-23', price: 4_000_000 }),
    ], byId);
    expect(rows.map((r) => [r.seen_on, r.n_reliable, r.n_excluded])).toEqual([['2026-08-22', 1, 0]]);
  });

  it('estimate blends this patch (week doubled) and flags thin evidence', () => {
    const byId = new Map<number, ListingRow>();
    const patch = patchInfoFrom([{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }]);
    const snaps = [
      snap({ uex_history_id: 1, id_listing: 1, seen_on: '2026-08-22', price: 4_000_000 }),
      snap({ uex_history_id: 2, id_listing: 2, seen_on: '2026-08-22', price: 4_200_000 }),
      snap({ uex_history_id: 3, id_listing: 3, seen_on: '2026-08-01', price: 6_000_000 }),
      snap({ uex_history_id: 4, id_listing: 4, seen_on: '2026-08-01', price: 6_500_000 }),
    ];
    const [e] = estimate(snaps, byId, patch, TODAY);
    expect(e).toMatchObject({ quality: 907, blend_window: 'week', game_version: '4.9', n_unclassified: 4, unreliable: false });
    // week rows weigh 2 each (4 of 6 total) → median lands on the week side
    expect(e.price_per_scu).toBe(4_200_000);
    const [thin] = estimate(snaps.slice(0, 1), byId, patch, TODAY);
    expect(thin).toMatchObject({ unreliable: true, reason: '1 listing' });
  });

  it('at a patch boundary the PREVIOUS patch first week stands in, flagged', () => {
    const patch = patchInfoFrom([
      { version: '4.9', seen_at: '2026-07-20T00:00:00Z' },
      { version: '4.10', seen_at: '2026-08-22T00:00:00Z' },
    ]);
    const snaps = [
      snap({ uex_history_id: 1, id_listing: 1, seen_on: '2026-07-21', price: 9_000_000 }),
      snap({ uex_history_id: 2, id_listing: 2, seen_on: '2026-07-23', price: 8_000_000 }),
      snap({ uex_history_id: 3, id_listing: 3, seen_on: '2026-07-25', price: 7_000_000 }),
      snap({ uex_history_id: 4, id_listing: 4, seen_on: '2026-08-20', price: 2_000_000 }), // end-of-patch dump — ignored
    ];
    const [e] = estimate(snaps, new Map(), patch, TODAY);
    expect(e).toMatchObject({ blend_window: 'previous_patch', game_version: '4.9', price_per_scu: 8_000_000, unreliable: true });
    expect(e.reason).toContain('previous patch only');
  });
});

describe('long-term benchmark (024b)', () => {
  const stat = (seen_on: string, median: number, game_version: string, n = 2): DailyStatRow => ({
    commodity_uuid: IRON, quality: 970, operation: 'sell', seen_on, game_version,
    median, p25: median * 0.9, p75: median * 1.1, price_min: median * 0.8, price_max: median * 1.2,
    n_reliable: 0, n_unclassified: n, n_excluded: 0,
  });
  const patches = patchInfoFrom([
    { version: '4.8', seen_at: '2026-06-01T00:00:00Z' },
    { version: '4.9', seen_at: '2026-07-20T00:00:00Z' },
  ]);
  const k = `${IRON}|970|sell`;

  it('drops each finished patch\'s last week and weights older patches down', () => {
    const b = benchmark([
      stat('2026-06-10', 10_000_000, '4.8'),
      stat('2026-06-20', 10_000_000, '4.8'),
      stat('2026-07-16', 2_000_000, '4.8'), // end-of-patch dump, inside the last 7 days → dropped
      stat('2026-08-01', 12_000_000, '4.9'),
      stat('2026-08-02', 12_000_000, '4.9'),
    ], patches);
    expect(b).toMatchObject({ days: 4, patches: 2 });
    // 4.9 days weigh 2×1.0 each, 4.8 days 2×0.8 → the median lands on the current patch
    expect(b!.price).toBe(12_000_000);
    expect(benchmark([stat('2026-08-01', 1, '4.9'), stat('2026-08-02', 1, '4.9')], patches)).toBeNull();
  });

  it('a thin window leans on the benchmark; lifetime listings carry the reliability', () => {
    const history = {
      dailyStats: new Map([[k, [
        stat('2026-06-10', 15_000_000, '4.8'), stat('2026-06-11', 15_000_000, '4.8'),
        stat('2026-07-25', 16_000_000, '4.9'), stat('2026-07-26', 16_000_000, '4.9'),
      ]]]),
      lifetimeListings: new Map([[k, 9]]),
    };
    const one = [snap({ uex_history_id: 1, id_listing: 1, seen_on: '2026-08-22', quality: 970, price: 30_000_000 })];
    const [e] = estimate(one, new Map(), patches, TODAY, history);
    expect(e).toMatchObject({ blend_window: 'benchmark', lifetime_listings: 9, benchmark: 16_000_000, benchmark_days: 4, benchmark_patches: 2, unreliable: false });
    // benchmark weight 2.5 × (3 − 1) = 5 vs the live point's 1 × 2 → benchmark wins the median
    expect(e.price_per_scu).toBe(16_000_000);
    expect(e.reason).toBe('benchmark-led · 1 listing this patch, 9 lifetime · 4 days / 2 patches');
    // no history → today's thin flag stays
    const [thin] = estimate(one, new Map(), patches, TODAY);
    expect(thin).toMatchObject({ blend_window: 'week', unreliable: true, reason: '1 listing', benchmark: null });
  });

  it('≥ 3 window listings keep the live blend with the benchmark alongside', () => {
    const history = {
      dailyStats: new Map([[k, [stat('2026-07-25', 16e6, '4.9'), stat('2026-07-26', 16e6, '4.9'), stat('2026-07-27', 16e6, '4.9')]]]),
      lifetimeListings: new Map([[k, 12]]),
    };
    const live = [1, 2, 3].map((i) => snap({ uex_history_id: i, id_listing: i, seen_on: '2026-08-22', quality: 970, price: 20_000_000 + i }));
    const [e] = estimate(live, new Map(), patches, TODAY, history);
    expect(e).toMatchObject({ blend_window: 'week', price_per_scu: 20_000_002, benchmark: 16_000_000, unreliable: false, reason: null });
  });

  it('two live listings far off the benchmark win outright — demand moved', () => {
    const history = {
      dailyStats: new Map([[k, [stat('2026-07-25', 4e6, '4.9'), stat('2026-07-26', 4e6, '4.9'), stat('2026-07-27', 4e6, '4.9')]]]),
      lifetimeListings: new Map([[k, 5]]),
    };
    const live = [1, 2].map((i) => snap({ uex_history_id: i, id_listing: i, seen_on: '2026-08-22', quality: 970, price: 20_000_000 }));
    const [e] = estimate(live, new Map(), patches, TODAY, history);
    expect(e).toMatchObject({ blend_window: 'week', price_per_scu: 20_000_000, unreliable: true });
    expect(e.reason).toBe('diverging from long-term · 2 listings');
  });

  it('a cell with history but nothing in the loaded window is benchmark-only', () => {
    const history = {
      dailyStats: new Map([[k, [stat('2026-06-10', 9e6, '4.8'), stat('2026-06-11', 9e6, '4.8'), stat('2026-06-12', 9e6, '4.8')]]]),
      lifetimeListings: new Map([[k, 2]]),
    };
    const [e] = estimate([], new Map(), patches, TODAY, history);
    expect(e).toMatchObject({ commodity_uuid: IRON, quality: 970, blend_window: 'benchmark', price_per_scu: 9_000_000, unreliable: true });
    expect(e.reason).toBe('benchmark only · 2 lifetime listings · 3 days / 1 patch');
  });
});

describe('runMarketDay', () => {
  it('merges state, extends the trail, classifies and estimates', () => {
    const prior = stored({ id_listing: 1, first_seen: '2026-08-21', last_seen: '2026-08-22' });
    const out = runMarketDay({
      today: TODAY,
      fetchedListings: [
        listing({ id_listing: 1, price: 3_500_000 }), // price cut vs yesterday
        listing({ id_listing: 2, is_sold_out: true }), // flips today
        listing({ id_listing: 3, user_username: 'bigstore' }),
      ],
      priorListings: [prior, stored({ id_listing: 4, first_seen: '2026-08-21', last_seen: '2026-08-22' })], // 4 vanished → quick sale
      priorObservations: [obs(1, '2026-08-22', 4_000_000), obs(4, '2026-08-22', 4_000_000)],
      snapshots: [
        snap({ uex_history_id: 1, id_listing: 1, seen_on: TODAY, price: 3_500_000 }),
        snap({ uex_history_id: 2, id_listing: 3, seen_on: TODAY, price: 4_000_000 }),
        snap({ uex_history_id: 3, id_listing: 4, seen_on: '2026-08-22', price: 4_000_000 }),
      ],
      puVersions: [{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }],
      materialNameByUuid: new Map([[IRON, 'Iron (Metal)']]),
      bracketAverage: new Map([[`${ITEM}|6`, 4_000_000]]),
      overrides: { allow: [], deny: ['bigstore'] },
    });
    const by = new Map(out.listings.map((l) => [l.id_listing, l]));
    expect(by.get(1)).toMatchObject({ first_seen: '2026-08-21', last_seen: TODAY, reliability: 'reliable', reason: 'price_cut' });
    expect(by.get(2)).toMatchObject({ first_seen: TODAY, sold_out_on: TODAY, reason: 'sold_out' });
    expect(by.get(3)).toMatchObject({ reason: 'storefront' });
    expect(by.get(4)).toMatchObject({ last_seen: '2026-08-22', reliability: 'reliable', reason: 'quick_sale' });
    expect(out.observations.map((o) => o.id_listing)).toEqual([1, 2, 3]);
    expect(out.sellers.find((s) => s.user_username === 'bigstore')?.flagged_manual).toBe(true);
    const [e] = out.estimates;
    expect(e).toMatchObject({ commodity_uuid: IRON, quality: 907, n_reliable: 2, n_storefront: 1, unreliable: true });
    expect(e.reason).toBe('2 listings · 1 storefront ignored');
  });
});

describe('escapeRegExp / cross-tag matching on odd catalog names', () => {
  it('treats metacharacters in a material name literally instead of as a pattern', () => {
    expect(escapeRegExp('a.b*c+(d)[e]{f}|g^$?\\')).toBe('a\\.b\\*c\\+\\(d\\)\\[e\\]\\{f\\}\\|g\\^\\$\\?\\\\');
    // "Iron**" used to throw "Nothing to repeat"; now it simply strips itself from the title
    expect(() => titleLooksCrossTagged('WTS Iron** 907Q | 2 SCU', 'Iron**')).not.toThrow();
    expect(titleLooksCrossTagged('WTS Iron** 907Q | 2 SCU', 'Iron**')).toBe(false);
    // a dot must not act as a wildcard: "axb" is not the material, so it
    // stays as a third residual word and the listing is flagged (the
    // unescaped pattern ate it and let the title through)
    expect(titleLooksCrossTagged('zeta kappa axb', 'a.b')).toBe(true);
  });
});
