import { describe, expect, it } from 'vitest';
import {
  benchmark,
  classifyListing,
  estimate,
  dailyStats,
  mapHistoryRows,
  mapListingRows,
  modalCategoryByItem,
  parsePieceCount,
  parseQualityRange,
  parseQuantityScu,
  patchInfoFrom,
  pieceUnitPrice,
  snapshotPoint,
  tierOfRange,
  unitOfFrom,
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
  it('064: a long-lived listing is fine on its own — flat for weeks or across the patch start', () => {
    const trail = Array.from({ length: 21 }, (_, i) => obs(1, `2026-08-${String(2 + i).padStart(2, '0')}`, 4_000_000));
    const flat = classifyListing({ ...listing({ id_listing: 1 }), first_seen: '2026-08-02', sold_out_on: null }, trail, ctx());
    expect(flat).toMatchObject({ reliability: 'unclassified', reason: null, unit_price: 4_000_000 });
    const span = classifyListing({ ...listing({ id_listing: 2 }), first_seen: '2026-07-18', sold_out_on: null },
      [obs(2, '2026-07-18', 4_000_000), obs(2, '2026-07-21', 4_000_000)], ctx());
    expect(span).toMatchObject({ reliability: 'unclassified', reason: null });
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

  it('flags a bulk sold-out habit; breadth is recorded and flags nobody (064)', () => {
    const rows = profileSellers([...many, one], new Map(), patchInfoFrom([]), { allow: [], deny: [] }, TODAY);
    const shop = rows.find((r) => r.user_username === 'shop')!;
    expect(shop).toMatchObject({ items: 6, listings: 12, flagged_auto: true, flagged_manual: null });
    expect(shop.sold_out_share).toBeCloseTo(11 / 12, 3);
    expect(rows.find((r) => r.user_username === 'miner')!.flagged_auto).toBe(false);
    // six items, twelve live listings, nothing stale: an active miner, not a storefront
    const busy = many.map((l) => ({ ...l, user_username: 'busy', is_sold_out: false }));
    const b = profileSellers(busy, new Map(), patchInfoFrom([]), { allow: [], deny: [] }, TODAY)[0];
    expect(b).toMatchObject({ items: 6, listings: 12, stale_listings: 0, flagged_auto: false });
  });
  it('064: an account is ousted at ten stale listings that are a third of what it lists', () => {
    const patch = patchInfoFrom([{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }]);
    const account = (total: number, stale: number) => {
      const ls = Array.from({ length: total }, (_, i) =>
        ({ ...listing({ id_listing: 500 + i, user_username: 'org' }), first_seen: '2026-07-10', last_seen: TODAY }));
      // stale: one price before the patch start and after it; the rest moved their price
      const trail = new Map(ls.map((l, i) => [l.id_listing, [
        obs(l.id_listing, '2026-07-15', 4_000_000),
        obs(l.id_listing, TODAY, i < stale ? 4_000_000 : 3_900_000),
      ]]));
      return profileSellers(ls, trail, patch, { allow: [], deny: [] }, TODAY)[0];
    };
    expect(account(30, 9)).toMatchObject({ stale_listings: 9, flagged_auto: false });
    expect(account(30, 10)).toMatchObject({ stale_listings: 10, flagged_auto: true });
    expect(account(31, 10)).toMatchObject({ stale_listings: 10, flagged_auto: false });
    // one stale listing no longer marks its seller
    expect(account(3, 1)).toMatchObject({ patch_spanning: 1, flagged_auto: false });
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

describe('064 — native-unit pricing', () => {
  const GEM = 'bbbbbbbb-0000-4000-8000-000000000002';
  const GEM_ITEM = 7001;
  const units = new Map([[GEM, 'piece' as const]]);
  const base = { first_seen: '2026-08-20', sold_out_on: null as string | null };
  const gem = (partial: Partial<FetchedListing> & { id_listing: number }) =>
    ({ ...listing({ uex_item_id: GEM_ITEM, commodity_uuid: GEM, id_category: 87, unit: 'unit',
      title: 'Dolivine 901Q', quality: 901, price: 80_000, ...partial }), ...base });
  const gctx = (over: Partial<Parameters<typeof classifyListing>[2]> = {}) => ctx({
    referencePerScu: () => 80_000,
    materialNameByUuid: new Map([[GEM, 'Dolivine (Mineral)']]),
    nativeUnitByUuid: units,
    ...over,
  });

  it('reads an announced piece count, and leaves qualities and prices alone', () => {
    expect(parsePieceCount('Hadanite x33', null)).toBe(33);
    expect(parsePieceCount('Hadanite 950Q', '12x in stock')).toBe(12);
    expect(parsePieceCount('Hadanite 950Q', 'pack of 10')).toBe(10);
    expect(parsePieceCount('Hadanite 950Q', '25 units available')).toBe(25);
    expect(parsePieceCount('Hadanite 950Q 500k', null)).toBeNull();
    expect(parsePieceCount('Hadanite', 'box of 957q stones')).toBeNull();
  });

  it('prices a piece by the unit the listing states', () => {
    expect(pieceUnitPrice('unit', 80_000, 33, false)).toBe(80_000); // the count is stock on hand
    expect(pieceUnitPrice(null, 80_000, null, false)).toBe(80_000);
    expect(pieceUnitPrice('pack', 800_000, 10, false)).toBe(80_000);
    expect(pieceUnitPrice('stack', 800_000, null, false)).toBeNull(); // no count, no price
    expect(pieceUnitPrice('pair', 160_000, null, false)).toBe(80_000);
    expect(pieceUnitPrice('hundred', 8_000_000, null, false)).toBe(80_000);
    expect(pieceUnitPrice('scu', 80_000, null, false)).toBeNull();
    expect(pieceUnitPrice('unit', 80_000, null, true)).toBeNull(); // "per scu" in the text
    expect(pieceUnitPrice('contract', 80_000, null, false)).toBeNull();
  });

  it('a piece good listed per unit is priced as it stands', () => {
    const c = classifyListing(gem({ id_listing: 1, description: 'x33 available' }), [], gctx());
    expect(c).toMatchObject({
      reliability: 'unclassified', reason: null, native_unit: 'piece',
      unit_price: 80_000, price_per_scu: null, qty_pieces: 33,
    });
  });
  it('a lot is divided by its announced count; no count, no price', () => {
    const lot = classifyListing(gem({ id_listing: 2, unit: 'pack', title: 'Dolivine 901Q pack of 10', price: 800_000 }), [], gctx());
    expect(lot).toMatchObject({ reliability: 'unclassified', unit_price: 80_000, qty_pieces: 10 });
    const blind = classifyListing(gem({ id_listing: 3, unit: 'stack', price: 800_000 }), [], gctx());
    expect(blind).toMatchObject({ reliability: 'unreliable', reason: 'unpriceable', unit_price: null });
  });
  it('a piece good listed per SCU has no honest conversion', () => {
    const scu = classifyListing(gem({ id_listing: 4, unit: 'scu', price: 80_000 }), [], gctx());
    expect(scu).toMatchObject({ reason: 'unpriceable', unit_price: null });
    const text = classifyListing(gem({ id_listing: 5, description: '80k per scu' }), [], gctx());
    expect(text).toMatchObject({ reason: 'unpriceable', unit_price: null });
  });
  it('per unit, a piece good meets no band; a lot keeps the narrow one', () => {
    // 33× the bracket's reference: a q1000 ask or a lot filed per unit —
    // the cell's median decides, not a band
    const high = classifyListing(gem({ id_listing: 6, price: 2_640_000 }), [], gctx());
    expect(high).toMatchObject({ reliability: 'unclassified', reason: null, unit_price: 2_640_000 });
    const low = classifyListing(gem({ id_listing: 8, price: 2_000 }), [], gctx());
    expect(low).toMatchObject({ reliability: 'unclassified', unit_price: 2_000 });
    const lot = classifyListing(gem({ id_listing: 9, unit: 'pack', title: 'Dolivine 901Q pack of 10', price: 4_000_000 }), [], gctx());
    expect(lot).toMatchObject({ reliability: 'unreliable', reason: 'unpriceable', unit_price: null });
  });
  it('stock on hand going down is turnover for a piece good too', () => {
    const o = (seen_on: string, pieces: number): Observation => ({ ...obs(7, seen_on, 80_000), qty_pieces: pieces });
    const c = classifyListing(gem({ id_listing: 7 }), [o('2026-08-21', 33), o('2026-08-23', 20)], gctx());
    expect(c).toMatchObject({ reliability: 'reliable', reason: 'qty_turnover' });
  });
  it('an SCU good is untouched: unit_price is the old price_per_scu', () => {
    const cases = [
      listing({ id_listing: 1 }),
      listing({ id_listing: 2, unit: 'cscu', price: 40_000 }),
      listing({ id_listing: 3, unit: 'unit', description: '2 SCU for 8m', price: 8_000_000 }),
      listing({ id_listing: 4, unit: 'unit' }),
      listing({ id_listing: 5, unit: 'unit', description: '4m per scu' }),
    ];
    for (const l of cases) {
      const c = classifyListing({ ...l, ...base }, [], ctx({ nativeUnitByUuid: units }));
      expect(c.native_unit, String(l.id_listing)).toBe('scu');
      expect(c.unit_price, String(l.id_listing)).toBe(c.price_per_scu);
    }
    expect(classifyListing({ ...cases[3], ...base }, [], ctx()).reason).toBe('unpriceable');
  });

  it('history rows price the way their listing does; an orphan only when listed per unit', () => {
    const unitOf = unitOfFrom(units);
    const s = (over: Partial<SnapshotRow> = {}) => snap({ uex_history_id: 1, id_listing: 1, seen_on: TODAY,
      uex_item_id: GEM_ITEM, commodity_uuid: GEM, unit: 'unit', quality: 901, price: 80_000, ...over });
    expect(snapshotPoint(s(), undefined, () => null, unitOf)).toMatchObject({ unit_price: 80_000, reliability: 'unclassified' });
    expect(snapshotPoint(s({ unit: 'pack', price: 800_000 }), undefined, () => null, unitOf))
      .toMatchObject({ reliability: 'unreliable', reason: 'unpriceable' });
    const lot = stored({ id_listing: 1, uex_item_id: GEM_ITEM, commodity_uuid: GEM, unit: 'pack', native_unit: 'piece', qty_pieces: 10 });
    expect(snapshotPoint(s({ unit: 'pack', price: 800_000 }), lot, () => null, unitOf)).toMatchObject({ unit_price: 80_000 });
    // the same row without the unit map is 024's rule: no SCU figure, unpriceable
    expect(snapshotPoint(s(), undefined)).toMatchObject({ reliability: 'unreliable', reason: 'unpriceable' });
  });

  it('a quality range inside one tier is a tier bid; across tiers or bare it is not', () => {
    expect(parseQualityRange('WTB Dolivine 800q-899q', null)).toEqual({ min: 800, max: 899 });
    expect(parseQualityRange('WTB Dolivine', 'q950 to q998 only')).toEqual({ min: 950, max: 998 });
    expect(parseQualityRange('WTB Dolivine 800q', null)).toBeNull();
    expect(parseQualityRange('WTB Dolivine 900q 500-700k', null)).toBeNull();
    expect(tierOfRange({ min: 800, max: 899 })).toBe(4);
    expect(tierOfRange({ min: 500, max: 700 })).toBeNull();
    const bid = classifyListing(gem({ id_listing: 8, operation: 'buy', title: 'WTB Dolivine 800q-899q', quality: 800, price: 30_000 }), [],
      gctx({ referencePerScu: () => 30_000 }));
    expect(bid).toMatchObject({ reliability: 'unreliable', reason: 'tier_bid', unit_price: 30_000 });
    const wide = classifyListing(gem({ id_listing: 9, operation: 'buy', title: 'WTB Dolivine 500-700', quality: 500, price: 30_000 }), [],
      gctx({ referencePerScu: () => 30_000 }));
    expect(wide.reason).toBeNull();
    const sell = classifyListing(gem({ id_listing: 10, title: 'Dolivine 800q-899q' }), [], gctx());
    expect(sell.reason).toBeNull();
  });

  it('a market day publishes per-piece estimates, each row saying its unit, and the tier bids', () => {
    const fetched = [1, 2, 3].map((i) => listing({ id_listing: i, uex_item_id: GEM_ITEM, commodity_uuid: GEM,
      id_category: 87, unit: 'unit', title: 'Dolivine 901Q', quality: 901, price: 70_000 + i * 5_000, user_username: `gem${i}` }));
    const out = runMarketDay({
      today: TODAY,
      fetchedListings: [
        ...fetched,
        listing({ id_listing: 20, user_username: 'ironman' }),
        listing({ id_listing: 30, uex_item_id: GEM_ITEM, commodity_uuid: GEM, id_category: 87, unit: 'unit',
          operation: 'buy', title: 'WTB Dolivine 800q-899q', quality: 800, price: 30_000, user_username: 'buyer' }),
      ],
      priorListings: [], priorObservations: [],
      snapshots: [
        ...fetched.map((l, i) => snap({ uex_history_id: 10 + i, id_listing: l.id_listing, seen_on: TODAY,
          uex_item_id: GEM_ITEM, commodity_uuid: GEM, unit: 'unit', quality: 901, price: l.price })),
        snap({ uex_history_id: 20, id_listing: 20, seen_on: TODAY }),
        snap({ uex_history_id: 30, id_listing: 30, seen_on: TODAY, uex_item_id: GEM_ITEM, commodity_uuid: GEM,
          unit: 'unit', operation: 'buy', quality: 800, price: 30_000 }),
      ],
      puVersions: [{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }],
      materialNameByUuid: new Map([[IRON, 'Iron (Metal)'], [GEM, 'Dolivine (Mineral)']]),
      bracketAverage: new Map(),
      overrides: { allow: [], deny: [] },
      nativeUnits: units,
    });
    const gemSell = out.estimates.find((e) => e.commodity_uuid === GEM && e.operation === 'sell')!;
    expect(gemSell).toMatchObject({ unit: 'piece', quality: 901, unit_price: 80_000, price_per_scu: 80_000, unreliable: false });
    expect(out.estimates.find((e) => e.commodity_uuid === IRON)).toMatchObject({ unit: 'scu', unit_price: 4_000_000 });
    // the one-tier bid is evidence for the tier, not a q800 cell
    expect(out.estimates.find((e) => e.commodity_uuid === GEM && e.operation === 'buy')).toBeUndefined();
    expect(out.tierBids).toEqual([{ id_listing: 30, commodity_uuid: GEM, tier: 4, quality_min: 800, quality_max: 899,
      price: 30_000, unit: 'piece', first_seen: TODAY, last_seen: TODAY }]);
    expect(out.dailyStats.find((d) => d.commodity_uuid === GEM)).toMatchObject({ unit: 'piece', median: 80_000 });
    expect(out.observations.find((o) => o.id_listing === 1)).toMatchObject({ qty_pieces: null });
  });

  it('days written in another unit stay out of a piece good\'s benchmark', () => {
    const k = `${GEM}|901|sell`;
    const day = (seen_on: string, unit?: 'scu' | 'piece'): DailyStatRow => ({
      commodity_uuid: GEM, quality: 901, operation: 'sell', seen_on, game_version: '4.9',
      median: unit === 'piece' ? 80_000 : 9_000_000, p25: 1, p75: 1, price_min: 1, price_max: 1,
      n_reliable: 0, n_unclassified: 2, n_excluded: 0, unit,
    });
    const patch = patchInfoFrom([{ version: '4.9', seen_at: '2026-07-20T00:00:00Z' }]);
    const run = (days: DailyStatRow[]) => estimate([], new Map(), patch, TODAY,
      { dailyStats: new Map([[k, days]]), lifetimeListings: new Map() }, () => null, unitOfFrom(units));
    expect(run([day('2026-08-01'), day('2026-08-02'), day('2026-08-03')])).toEqual([]);
    expect(run([day('2026-08-01', 'piece'), day('2026-08-02', 'piece'), day('2026-08-03', 'piece')])[0])
      .toMatchObject({ unit: 'piece', unit_price: 80_000, blend_window: 'benchmark' });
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
