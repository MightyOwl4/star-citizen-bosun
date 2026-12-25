import { describe, expect, it } from 'vitest';
import {
  defaultMeasure,
  feedMismatch,
  feedStock,
  feedWantedList,
  parseListingRef,
  wantedLineKey,
  type UexListing,
} from '@/lib/uex';

describe('parseListingRef', () => {
  it('takes a bare id, an ?id= query, a numeric tail or a slug tail', () => {
    expect(parseListingRef(' 187805 ')).toEqual({ id: 187805 });
    expect(parseListingRef('https://uexcorp.space/marketplace/listing/?id=42')).toEqual({ id: 42 });
    expect(parseListingRef('https://uexcorp.space/marketplace/listing/42/')).toEqual({ id: 42 });
    expect(parseListingRef('https://uexcorp.space/marketplace/listing/iron-P45wWY4q0f')).toEqual({
      slug: 'iron-P45wWY4q0f',
    });
    expect(parseListingRef('uexcorp.space/marketplace/listing/iron-P45wWY4q0f')).toEqual({
      slug: 'iron-P45wWY4q0f',
    });
    expect(parseListingRef('iron-P45wWY4q0f')).toEqual({ slug: 'iron-P45wWY4q0f' });
  });
  it('rejects noise', () => {
    expect(parseListingRef('')).toBeNull();
    expect(parseListingRef('iron')).toBeNull();
    expect(parseListingRef('https://uexcorp.space/')).toBeNull();
  });
});

describe('defaultMeasure', () => {
  it('a count line sells pieces; box/crate ads count boxes; the rest is SCU', () => {
    expect(defaultMeasure('scu', 'count')).toBe('pieces');
    expect(defaultMeasure('box', 'scu')).toBe('boxes');
    expect(defaultMeasure('crate', 'scu')).toBe('boxes');
    expect(defaultMeasure('unit', 'scu')).toBe('scu');
    expect(defaultMeasure(null, 'scu')).toBe('scu');
  });
});

describe('feedStock', () => {
  const scu = (quantity: number) => ({ quantity, unit: 'scu' as const });
  it('whole SCU: cut off by default, rounded on request', () => {
    expect(feedStock(scu(7.4), undefined, 'scu', 'cut')).toBe(7);
    expect(feedStock(scu(7.6), undefined, 'scu', 'cut')).toBe(7);
    expect(feedStock(scu(7.6), undefined, 'scu', 'round')).toBe(8);
    expect(feedStock(scu(0.999), undefined, 'scu', 'cut')).toBe(0);
    expect(feedStock(scu(2.9999999999), undefined, 'scu', 'cut')).toBe(3);
  });
  it('boxes: the count of boxes behind the line, unknown without box data', () => {
    const boxes = [
      { capacity: 2, fill: 2, count: 1 },
      { capacity: 1, fill: 1, count: 3 },
      { capacity: 1, fill: 0.202, count: 1 },
    ];
    expect(feedStock(scu(5.202), boxes, 'boxes', 'cut')).toBe(5);
    expect(feedStock(scu(5.202), undefined, 'boxes', 'cut')).toBeNull();
    expect(feedStock(scu(5.202), [], 'boxes', 'cut')).toBeNull();
  });
  it('nothing released is 0 in every measure, boxes known or not', () => {
    expect(feedStock(scu(0), undefined, 'boxes', 'cut')).toBe(0);
    expect(feedStock(scu(0), undefined, 'scu', 'round')).toBe(0);
    expect(feedStock({ quantity: 0, unit: 'count' }, undefined, 'pieces', 'cut')).toBe(0);
  });
  it('pieces: the count, never a fraction', () => {
    expect(feedStock({ quantity: 12, unit: 'count' }, undefined, 'pieces', 'cut')).toBe(12);
    expect(feedStock({ quantity: 12.5, unit: 'count' }, undefined, 'pieces', 'round')).toBe(12);
  });
});

describe('feedMismatch', () => {
  const listing: UexListing = {
    id: 1,
    slug: 'iron-x',
    title: 'Iron',
    location: null,
    unit: 'scu',
    quality: 874,
    in_stock: 1,
    is_sold_out: false,
    id_item: 5918,
    operation: 'sell',
    date_expiration: null,
    user_username: 'someone',
  };
  it('is silent when item and quality agree', () => {
    expect(feedMismatch({ quality: 874, unit: 'scu', uexItemId: 5918 }, listing)).toEqual([]);
    expect(feedMismatch({ quality: 874, unit: 'scu', uexItemId: null }, listing)).toEqual([]);
  });
  it('names each disagreement', () => {
    const lines = feedMismatch({ quality: 970, unit: 'count', uexItemId: 1 }, { ...listing, operation: 'buy' });
    expect(lines).toEqual([
      'the listing is a "buy" ad, not a sale',
      'the listing sells a different item than this line',
      'the listing says Q874, the line is Q970',
      'the listing counts SCU, this line counts pieces',
    ]);
  });
});

describe('matchListings (v2)', () => {
  const line = (over: Partial<import('@/lib/uex').MatchLine>): import('@/lib/uex').MatchLine => ({
    key: 'm1:970:scu',
    subjectUuid: 'm1',
    quality: 970,
    unit: 'scu',
    name: 'Stileron',
    uexItemId: 777,
    ...over,
  });
  const ad = (over: Partial<UexListing>): UexListing => ({
    id: 1,
    slug: 's',
    title: 'Stileron Q970',
    location: 'Kel-To - Teasa Spaceport - Lorville',
    unit: 'scu',
    quality: 970,
    in_stock: 1,
    is_sold_out: false,
    id_item: 777,
    operation: 'sell',
    date_expiration: null,
    user_username: 'owl',
    ...over,
  });
  it('ties by item id and exact quality, presets the measure, lists the rest', async () => {
    const { matchListings } = await import('@/lib/uex');
    const r = matchListings(
      [ad({}), ad({ id: 2, quality: 874, title: 'Stileron Q874' }), ad({ id: 3, operation: 'buy' }), ad({ id: 4, unit: 'box', id_item: 778, title: 'Iron' })],
      [line({}), line({ key: 'm2:874:scu', subjectUuid: 'm2', quality: 874, name: 'Iron', uexItemId: 778 })],
      [],
    );
    expect(r.add.map((a) => [a.listing.id, a.line.key, a.measure])).toEqual([[1, 'm1:970:scu', 'scu']]);
    expect(r.unmatched.map((u) => u.id)).toEqual([2, 4]);
    expect(r.prune).toEqual([]);
  });
  it('falls back to the name in the title when the item id is unknown; a fed line or listing is left alone', async () => {
    const { matchListings } = await import('@/lib/uex');
    const r = matchListings(
      [ad({ id_item: null, title: 'Fresh STILERON, 970' }), ad({ id: 9, title: 'x' })],
      [line({ uexItemId: null })],
      [{ id: 50, listing_id: 9, subject_uuid: 'zz', quality: null, unit: 'scu', auto: false }],
    );
    expect(r.add.map((a) => a.listing.id)).toEqual([1]);
    expect(r.unmatched).toEqual([]);
  });
  it('051: a set line takes a listing whose item is no catalog item and whose title names the set', async () => {
    const { matchListings } = await import('@/lib/uex');
    const set = line({ key: 'set-1:883:count', subjectUuid: 'set-1', quality: 883, unit: 'count', name: 'Defiance', uexItemId: null, set: true });
    const helmet = line({ key: 'h:883:count', subjectUuid: 'h', quality: 883, unit: 'count', name: 'Defiance Helmet', uexItemId: 4399 });
    const catalog = new Set([4399, 777]);
    const r = matchListings(
      [
        // UEX's own "Full Set" item: no game id, so not in the catalog map
        ad({ id: 1, id_item: 5137, title: 'Defiance full set', quality: 883, unit: 'unit' }),
        // the helmet's own listing names the suit too — it is the helmet's
        ad({ id: 2, id_item: 4399, title: 'Defiance Helmet', quality: 883, unit: 'unit' }),
        // another catalog item whose title merely mentions the name
        ad({ id: 3, id_item: 777, title: 'Stileron for Defiance crafts', quality: 883 }),
        // a set listing of another quality
        ad({ id: 4, id_item: 5137, title: 'Defiance full set', quality: 700, unit: 'unit' }),
      ],
      [set, helmet],
      [],
      catalog,
    );
    expect(r.add.map((a) => [a.listing.id, a.line.key, a.measure])).toEqual([
      [1, 'set-1:883:count', 'pieces'],
      [2, 'h:883:count', 'pieces'],
    ]);
    expect(r.unmatched.map((u) => u.id)).toEqual([3, 4]);
  });
  it('prunes auto feeds whose listing is gone, never a hand tie', async () => {
    const { matchListings } = await import('@/lib/uex');
    const r = matchListings(
      [ad({})],
      [],
      [
        { id: 50, listing_id: 1, subject_uuid: 'm1', quality: 970, unit: 'scu', auto: true },
        { id: 51, listing_id: 2, subject_uuid: 'm2', quality: 874, unit: 'scu', auto: true },
        { id: 52, listing_id: 3, subject_uuid: 'm3', quality: 874, unit: 'scu', auto: false },
      ],
    );
    expect(r.prune).toEqual([51]);
    expect(r.add).toEqual([]);
  });
  it('ties a listing for stock that is held but not on the lens, so it is fed zero (067)', async () => {
    const { matchListings, feedWantedList } = await import('@/lib/uex');
    const hidden = line({ key: 'm1:747:scu', quality: 747 });
    const r = matchListings(
      [
        ad({}),
        ad({ id: 2, quality: 747, title: 'Stileron Q747 [5.0 inventory]' }),
        // no item id: a name is never enough to zero a listing
        ad({ id: 3, quality: 747, id_item: null, title: 'Stileron Q747 again' }),
        // not held at all: stays unmatched
        ad({ id: 4, quality: 681, title: 'Stileron Q681' }),
        // no quality on the listing: nothing exact to go by
        ad({ id: 5, quality: null, title: 'Stileron' }),
      ],
      [line({})],
      [],
      new Set([777]),
      [hidden],
    );
    expect(r.add.map((a) => [a.listing.id, a.line.key])).toEqual([[1, 'm1:970:scu'], [2, 'm1:747:scu']]);
    expect(r.unmatched.map((u) => u.id)).toEqual([3, 4, 5]);
    // the tie made, the lens releases nothing of it: sold out
    const feed = { id: 9, subject_uuid: 'm1', quality: 747, unit: 'scu', measure: 'scu', listing_location: null, min_stock: null, listing_price: null };
    const [w] = feedWantedList(
      [feed as never],
      { exposed: [{ subjectUuid: 'm1', quality: 970, quantity: 3, unit: 'scu' }], trace: [] as never },
      { chainOf: () => [], known: new Set() } as never,
      { rounding: 'cut', locationOnly: false },
    );
    expect(w.raw).toBe(0);
  });
  it('a held line already fed elsewhere takes no second listing', async () => {
    const { matchListings } = await import('@/lib/uex');
    const r = matchListings(
      [ad({ id: 2, quality: 747 })],
      [],
      [{ id: 60, listing_id: 99, subject_uuid: 'm1', quality: 747, unit: 'scu', auto: true }],
      new Set([777]),
      [line({ key: 'm1:747:scu', quality: 747 })],
    );
    expect(r.add).toEqual([]);
    expect(r.unmatched.map((u) => u.id)).toEqual([2]);
  });
});

describe('locations (v2)', () => {
  it('locationTerms splits the UEX text into its places', async () => {
    const { locationTerms } = await import('@/lib/uex');
    expect(locationTerms('Kel-To - Teasa Spaceport - Lorville')).toEqual([
      'kel-to - teasa spaceport - lorville',
      'kel-to',
      'teasa spaceport',
      'lorville',
    ]);
    expect(locationTerms('')).toEqual([]);
    expect(locationTerms(null)).toEqual([]);
  });
  it('exposedByHolding splits a line by holding from the trace', async () => {
    const { exposedByHolding } = await import('@/lib/uex');
    const row = (holdingId: number) => ({ holdingId, subjectUuid: 'm1', quality: 970, unit: 'scu' as const });
    const m = exposedByHolding([
      { row: row(1), steps: [{ action: 'exposed', quantity: 5 }, { action: 'trimmed', quantity: 1.5 }] },
      { row: row(2), steps: [{ action: 'exposed', quantity: 3 }, { action: 'hidden', quantity: 3 }] },
      { row: row(3), steps: [], boxes: { exposed: [{ capacity: 2, fill: 2, count: 2 }] } },
    ]);
    expect(m.get('m1:970:scu')).toEqual([
      { holdingId: 1, quantity: 3.5 },
      { holdingId: 3, quantity: 4, boxes: [{ capacity: 2, fill: 2, count: 2 }] },
    ]);
  });
  it('sharesAtPlace keeps the holdings whose place chain names a term; unknown places keep all', async () => {
    const { sharesAtPlace } = await import('@/lib/uex');
    const shares = [
      { holdingId: 1, quantity: 3.5 },
      { holdingId: 3, quantity: 4 },
    ];
    const chain = (id: number) => (id === 1 ? ['teasa spaceport', 'lorville', 'hurston'] : ['ruin station', 'pyro']);
    const known = new Set(['lorville', 'ruin station', 'hurston']);
    expect(sharesAtPlace(shares, ['kel-to', 'lorville'], chain, known)).toEqual({ known: 'lorville', shares: [shares[0]] });
    expect(sharesAtPlace(shares, ['nowhere'], chain, known)).toEqual({ known: null, shares });
  });
});

describe('v3: one wanted list for the reconciler, the button and the marks', () => {
  it('feedWantedList: whole release, place-split, unknown place, gone line', async () => {
    const { feedWantedList, placeChainBuilder } = await import('@/lib/uex');
    const places = placeChainBuilder(
      [
        { uuid: 'L', name: 'Lorville', parent_name: 'Hurston' },
        { uuid: 'T', name: 'Teasa Spaceport', parent_name: 'Lorville' },
        { uuid: 'R', name: 'Ruin Station', parent_name: 'Pyro' },
      ],
      [
        { id: 1, location_uuid: 'T' },
        { id: 2, location_uuid: 'R' },
      ],
    );
    const exposure = {
      exposed: [{ subjectUuid: 'm1', quality: 970, quantity: 7.4, unit: 'scu' as const }],
      trace: [
        { row: { holdingId: 1, subjectUuid: 'm1', quality: 970, unit: 'scu' as const }, steps: [{ action: 'exposed', quantity: 4.4 }] },
        { row: { holdingId: 2, subjectUuid: 'm1', quality: 970, unit: 'scu' as const }, steps: [{ action: 'exposed', quantity: 3 }] },
      ],
    };
    const feed = (over: Partial<import('@/lib/uex').FeedWanted['feed']>) => ({
      id: 7,
      subject_uuid: 'm1',
      quality: 970,
      unit: 'scu' as const,
      measure: 'scu' as const,
      listing_location: null,
      wanted_stock: null,
      location_note: null,
      ...over,
    });
    const whole = feedWantedList([feed({})], exposure, places, { rounding: 'cut', locationOnly: false });
    expect(whole.map((w) => [w.wanted, w.note])).toEqual([[7, null]]);
    const split = feedWantedList(
      [feed({ listing_location: 'Kel-To - Teasa Spaceport - Lorville' }), feed({ id: 8, listing_location: 'Nowhere' }), feed({ id: 9, subject_uuid: 'gone' })],
      exposure,
      places,
      { rounding: 'cut', locationOnly: true },
    );
    expect(split.map((w) => [w.feed.id, w.wanted, w.note])).toEqual([
      [7, 4, 'at lorville'],
      [8, 7, 'place not recognised — whole release'],
      [9, 0, null],
    ]);
  });
  it('v4: the floor — a per-listing minimum wins over the value floor; under either the listing is held at 0', async () => {
    const { applyFloor, feedWantedList, placeChainBuilder } = await import('@/lib/uex');
    const base = { measure: 'scu' as const, min_stock: null, listing_price: 100_000 };
    // 7 SCU × 100k = 700k: under a 1M value floor
    expect(applyFloor(base, 7, { minValueAuec: 1_000_000 })).toEqual({
      wanted: 0,
      held: 'under the 1,000,000 aUEC minimum (700,000 aUEC listed)',
    });
    expect(applyFloor(base, 12, { minValueAuec: 1_000_000 })).toEqual({ wanted: 12, held: null });
    // no floor, or no price to judge by: the honest number
    expect(applyFloor(base, 7, { minValueAuec: 0 })).toEqual({ wanted: 7, held: null });
    expect(applyFloor({ ...base, listing_price: null }, 7, { minValueAuec: 1_000_000 })).toEqual({ wanted: 7, held: null });
    // the listing's own minimum replaces the value floor — both ways
    expect(applyFloor({ ...base, min_stock: 15 }, 12, { minValueAuec: 0 })).toEqual({
      wanted: 0,
      held: 'under the 15 SCU minimum',
    });
    expect(applyFloor({ ...base, min_stock: 5 }, 7, { minValueAuec: 1_000_000 })).toEqual({ wanted: 7, held: null });
    // sold out stays sold out; unknown stays unknown
    expect(applyFloor({ ...base, min_stock: 5 }, 0, { minValueAuec: 0 })).toEqual({ wanted: 0, held: null });
    expect(applyFloor(base, null, { minValueAuec: 1_000_000 })).toEqual({ wanted: null, held: null });

    // and through the list: raw keeps the honest number
    const places = placeChainBuilder([], []);
    const exposure = {
      exposed: [{ subjectUuid: 'm1', quality: 970, quantity: 7.4, unit: 'scu' as const }],
      trace: [{ row: { holdingId: 1, subjectUuid: 'm1', quality: 970, unit: 'scu' as const }, steps: [{ action: 'exposed', quantity: 7.4 }] }],
    };
    const feed = {
      id: 7,
      subject_uuid: 'm1',
      quality: 970,
      unit: 'scu' as const,
      measure: 'scu' as const,
      listing_location: null,
      wanted_stock: null,
      location_note: null,
      min_stock: null,
      listing_price: 100_000,
    };
    const [w] = feedWantedList([feed], exposure, places, { rounding: 'cut', locationOnly: false, minValueAuec: 1_000_000 });
    expect([w.raw, w.wanted, w.held]).toEqual([7, 0, 'under the 1,000,000 aUEC minimum (700,000 aUEC listed)']);
  });
  it('feedsByCell groups feeds by subject and tier, skipping quality-less ones', async () => {
    const { feedsByCell } = await import('@/lib/uex');
    const m = feedsByCell(
      [
        { subject_uuid: 'm1', quality: 970 },
        { subject_uuid: 'm1', quality: 955 },
        { subject_uuid: 'm1', quality: 874 },
        { subject_uuid: 'm2', quality: null },
      ],
      (q) => Math.floor(q / 100),
    );
    expect([...m.keys()]).toEqual(['m1:9', 'm1:8']);
    expect(m.get('m1:9')?.length).toBe(2);
  });
});

describe('071: craftable items count as available', () => {
  const places = { chainOf: () => [], known: new Set<string>() };
  const feed = (over: Partial<Parameters<typeof feedWantedList>[0][number]> = {}) => ({
    id: 1, subject_uuid: 'item-pod', quality: 874, unit: 'count' as const, measure: 'pieces' as const,
    listing_location: null, wanted_stock: null, location_note: null, ...over,
  });
  const opts = { rounding: 'cut' as const, locationOnly: false };

  it('adds the craftable count to what the lens releases, and says so', () => {
    const exposure = { exposed: [{ subjectUuid: 'item-pod', quality: 874, quantity: 1, unit: 'count' as const }], trace: [] };
    const craftable = new Map([[wantedLineKey('item-pod', 874, 'count'), 3]]);
    const [w] = feedWantedList([feed()], exposure, places, { ...opts, craftable });
    expect(w).toMatchObject({ wanted: 4, raw: 4, note: '+3 craftable' });
  });

  it('a line with nothing in the Stash is not sold out while items are craftable', () => {
    const craftable = new Map([[wantedLineKey('item-pod', 874, 'count'), 2]]);
    const [w] = feedWantedList([feed()], { exposed: [], trace: [] }, places, { ...opts, craftable });
    expect(w.wanted).toBe(2);
    // another quality of the same item gets nothing: quality stays exact
    const [other] = feedWantedList([feed({ quality: 900 })], { exposed: [], trace: [] }, places, { ...opts, craftable });
    expect(other).toMatchObject({ wanted: 0, note: null });
  });

  it('the floor judges the whole number', () => {
    const craftable = new Map([[wantedLineKey('item-pod', 874, 'count'), 2]]);
    const [w] = feedWantedList([feed({ min_stock: 3 })], { exposed: [], trace: [] }, places, { ...opts, craftable });
    expect(w).toMatchObject({ wanted: 0, raw: 2 });
  });
});
