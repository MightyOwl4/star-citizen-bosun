import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  ago,
  cleanDraft,
  foldHits,
  hitAges,
  hitLine,
  newestFirst,
  paceLabel,
  parseUexLink,
  tierInfo,
  timeLeft,
  uexListingLink,
  uexSearchLink,
  watchProblem,
  watchSummary,
  type WatchDraft,
  type WatchHit,
} from '@/lib/uexWatch';

const draft = (over: Partial<WatchDraft> = {}): WatchDraft => ({ ...EMPTY_DRAFT, uex_item_id: 101, ...over });
const hit = (over: Partial<WatchHit> = {}): WatchHit => ({
  id: 1, watch_id: 7, listing_id: 5001, slug: 'wts-iron-abc', title: 'WTS Iron 1000q', operation: 'sell',
  quality: 1000, price: 4200, unit: 'scu', currency: 'aUEC', location: 'Lorville',
  listed_at: null, found_at: '2026-12-25T12:00:00Z', seen_at: null, ...over,
});

describe('watchSummary', () => {
  it('says what a watch looks for in one line', () => {
    expect(watchSummary(draft({ quality_min: 950 }), 'Iron')).toBe('Iron · q950+ · for sale');
    expect(
      watchSummary(draft({ quality_min: 900, quality_max: 1000, price_max: 4200, id_star_system: 68, operation: 'buy' }), 'Iron'),
    ).toBe('Iron · q900–1000 · ≤ 4,200 · Stanton · wanted to buy');
    expect(watchSummary(draft({ quality_max: 500 }), 'Iron')).toBe('Iron · ≤ q500 · for sale');
    expect(watchSummary(draft({ quality_min: 1000, quality_max: 1000 }), 'Iron')).toBe('Iron · q1000 · for sale');
  });

  it('a words-only watch quotes its words; an unknown good shows its UEX id', () => {
    expect(watchSummary(draft({ uex_item_id: null, words: ' defiance core ' }), null)).toBe('“defiance core” · for sale');
    expect(watchSummary(draft({ words: 'pristine' }), 'Iron')).toBe('Iron + “pristine” · for sale');
    expect(watchSummary(draft(), null)).toBe('UEX item 101 · for sale');
    expect(watchSummary(draft({ id_star_system: 999 }), 'Iron')).toBe('Iron · system 999 · for sale');
  });

  it('names the UEX category: section and name, one word when they agree, the number when unknown', () => {
    expect(watchSummary(draft({ uex_item_id: null, words: 'iron', id_category: 36 }), null)).toBe('“iron” · Commodities · for sale');
    expect(watchSummary(draft({ uex_item_id: null, words: 'iron', id_category: 3 }), null)).toBe('“iron” · Armor › Helmets · for sale');
    expect(watchSummary(draft({ id_category: 9999 }), 'Iron')).toBe('Iron · category 9999 · for sale');
  });
});

describe('watchProblem', () => {
  it('something must narrow a watch', () => {
    expect(watchProblem(draft())).toBeNull();
    expect(watchProblem(draft({ uex_item_id: null }))).toMatch(/Pick a good/);
    expect(watchProblem(draft({ uex_item_id: null, words: 'ab ' }))).toMatch(/three letters/);
    expect(watchProblem(draft({ uex_item_id: null, words: 'iron' }))).toBeNull();
  });

  it('says a bad range, price, or too long a text', () => {
    expect(watchProblem(draft({ quality_min: 900, quality_max: 800 }))).toMatch(/above the highest/);
    expect(watchProblem(draft({ quality_min: 1001 }))).toMatch(/0 to 1000/);
    expect(watchProblem(draft({ quality_max: 87.5 }))).toMatch(/whole number/);
    expect(watchProblem(draft({ price_max: 0 }))).toMatch(/above zero/);
    expect(watchProblem(draft({ words: 'x'.repeat(61) }))).toMatch(/60 characters/);
    expect(watchProblem(draft({ name: 'x'.repeat(41) }))).toMatch(/40 characters/);
  });

  it('blanks are saved as nothing', () => {
    expect(cleanDraft(draft({ name: '  ', words: ' iron ' }))).toMatchObject({ name: null, words: 'iron' });
  });
});

describe('parseUexLink', () => {
  it('reads the link from the owner’s example', () => {
    expect(parseUexLink('https://uexcorp.space/marketplace/home/?search=iron&type=item&quality_start=1000')).toEqual({
      fields: { words: 'iron', quality_min: 1000 },
      ignored: [],
      problem: null,
    });
  });

  it('reads every part a watch has, and names the parts it has no use for', () => {
    const r = parseUexLink(
      'https://uexcorp.space/marketplace/home/?search=iron&type=item&operation=buy&id_item=101' +
        '&id_category=36&quality_start=900&quality_end=1000&price_end=9000&id_star_system=68&sort=date_desc&advertiser=bob&unit=scu&page=',
    );
    expect(r.problem).toBeNull();
    expect(r.fields).toEqual({
      words: 'iron', operation: 'buy', uex_item_id: 101, id_category: 36, quality_min: 900, quality_max: 1000, price_max: 9000, id_star_system: 68,
    });
    expect(r.ignored).toEqual(['sort', 'advertiser', 'unit']);
  });

  it('the category in the path is read; UEX’s empty parts are not named', () => {
    const r = parseUexLink('https://uexcorp.space/marketplace/home/id_category/36/?search=quartz&mode=&favorites=&set_lang=en_US');
    expect(r).toEqual({ fields: { words: 'quartz', id_category: 36 }, ignored: [], problem: null });
  });

  it('a link that is not a marketplace search says so', () => {
    expect(parseUexLink('iron q1000').problem).toMatch(/not a link/);
    expect(parseUexLink('https://example.com/marketplace/home/?search=iron').problem).toMatch(/not a UEX link/);
    expect(parseUexLink('https://uexcorp.space.evil.example/marketplace/home/?search=iron').problem).toMatch(/not a UEX link/);
    expect(parseUexLink('https://uexcorp.space/marketplace/item/info/wts-iron/').problem).toMatch(/not a marketplace search/);
    expect(parseUexLink('https://uexcorp.uk/marketplace/home/?search=iron').problem).toBeNull();
  });

  it('services, rentals and a search that narrows nothing cannot be watched', () => {
    expect(parseUexLink('https://uexcorp.space/marketplace/home/?search=escort&type=services').problem).toMatch(/Only goods/);
    expect(parseUexLink('https://uexcorp.space/marketplace/home/?search=iron&operation=rent').problem).toMatch(/sell or to buy/);
    expect(parseUexLink('https://uexcorp.space/marketplace/home/?type=item&quality_start=900').problem).toMatch(/nothing would narrow/);
    expect(parseUexLink('https://uexcorp.space/marketplace/home/?search=ir').problem).toMatch(/nothing would narrow/);
  });

  it('nonsense numbers are left out, not guessed', () => {
    const r = parseUexLink('https://uexcorp.space/marketplace/home/?search=iron&quality_start=abc&quality_end=5000&price_end=-1&id_item=x');
    expect(r.fields).toEqual({ words: 'iron' });
  });
});

describe('links to UEX', () => {
  it('a watch opens UEX’s own search with its filters, newest first', () => {
    const link = uexSearchLink(draft({ id_category: 36, quality_min: 950, price_max: 4200, id_star_system: 68 }), 'Iron');
    const u = new URL(link);
    expect(u.origin + u.pathname).toBe('https://uexcorp.space/marketplace/home/');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      search: 'Iron', type: 'item', operation: 'sell', id_item: '101', id_category: '36', quality_start: '950', price_end: '4200',
      id_star_system: '68', sort: 'date_desc',
    });
  });

  it('what is built reads back as the same watch', () => {
    const w = draft({ uex_item_id: null, words: 'defiance core', id_category: 5, operation: 'buy', quality_min: 800, quality_max: 900 });
    const back = parseUexLink(uexSearchLink(w, null));
    expect(back.problem).toBeNull();
    expect(back.fields).toEqual({ words: 'defiance core', id_category: 5, operation: 'buy', quality_min: 800, quality_max: 900 });
    expect(back.ignored).toEqual(['sort']);
  });

  it('a hit opens its own listing', () => {
    expect(uexListingLink('wts-iron-950q-6syZ')).toBe('https://uexcorp.space/marketplace/item/info/wts-iron-950q-6syZ/');
  });
});

describe('time', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  it('how long a watch has left', () => {
    expect(timeLeft('2027-01-01T12:00:00Z', now)).toEqual({ active: true, soon: false, text: '7 d' });
    expect(timeLeft('2026-12-31T15:30:00Z', now)).toEqual({ active: true, soon: false, text: '6 d 3 h' });
    expect(timeLeft('2026-12-25T17:10:00Z', now)).toEqual({ active: true, soon: true, text: '5 h' });
    expect(timeLeft('2026-12-25T12:12:30Z', now)).toEqual({ active: true, soon: true, text: '12 min' });
    expect(timeLeft('2026-12-25T12:00:00Z', now)).toEqual({ active: false, soon: false, text: 'lapsed' });
    expect(timeLeft('2026-12-24T12:00:00Z', now).active).toBe(false);
  });

  it('how long ago', () => {
    expect(ago('2026-12-25T11:59:20Z', now)).toBe('40 s ago');
    expect(ago('2026-12-25T11:48:00Z', now)).toBe('12 min ago');
    expect(ago('2026-12-25T09:00:00Z', now)).toBe('3 h ago');
    expect(ago('2026-12-23T12:00:00Z', now)).toBe('2 d ago');
    expect(ago(null, now)).toBe('never');
  });

  it('pace in words', () => {
    expect([1, 15, 30, 60].map(paceLabel)).toEqual(['immediate', 'every 15 min', 'every 30 min', 'every 60 min']);
  });
});

describe('tierInfo', () => {
  const claim = { tier: 1, account_days: 3, holds: false, active_weeks: 0, desktop_weeks: 1 };
  it('tier 1 says what tier 2 still takes, and where tier 3 stands', () => {
    const t = tierInfo(claim);
    expect(t).toMatchObject({ tier: 1, watches: 3, immediate: false });
    expect(t.next).toMatch(/Tier 2 \(10 watches\) takes an account 4 weeks old \(3 days so far\), something in it/);
    expect(t.next).toMatch(/changes in 2 of the last 4 weeks \(0 so far\)/);
    expect(t.next).toMatch(/1 of 4 weeks so far/);
  });

  it('tier 2 points at tier 3; tier 3 has nothing above it', () => {
    expect(tierInfo({ ...claim, tier: 2, desktop_weeks: 3 })).toMatchObject({
      tier: 2, watches: 10, immediate: false, next: expect.stringMatching(/^Tier 3 .* 3 of 4 weeks so far\.$/),
    });
    // the flag stays when the use is gone: the numbers no longer matter
    expect(tierInfo({ ...claim, tier: 3, desktop_weeks: 0 })).toEqual({ tier: 3, watches: 20, immediate: true, next: null });
  });
});

describe('foldHits — one notice, never a burst', () => {
  const nameOf = (id: number) => (id === 7 ? 'Iron q1000' : `watch ${id}`);
  it('nothing new is no notice', () => {
    expect(foldHits([], nameOf)).toBeNull();
  });

  it('one hit names the listing and can open it', () => {
    expect(foldHits([hit()], nameOf)).toEqual({
      title: 'UEX monitor — Iron q1000',
      body: 'WTS Iron 1000q — q1000 · 4,200 aUEC/scu · Lorville',
      slug: 'wts-iron-abc',
    });
  });

  it('a dozen hits of one watch are one notice with the best offer', () => {
    const hits = Array.from({ length: 12 }, (_, i) => hit({ id: i + 1, listing_id: 5000 + i, price: 5000 - i * 50 }));
    expect(foldHits(hits, nameOf)).toEqual({
      title: 'UEX monitor — Iron q1000',
      body: '12 new listings, from 4,450 aUEC/scu',
      slug: null,
    });
  });

  it('for listings that want to buy, the best is the highest', () => {
    const hits = [hit({ operation: 'buy', price: 3000 }), hit({ id: 2, listing_id: 5002, operation: 'buy', price: 3900 })];
    expect(foldHits(hits, nameOf)!.body).toBe('2 new listings, up to 3,900 aUEC/scu');
  });

  it('several watches at once are counted together; a listing on two watches once', () => {
    const hits = [hit(), hit({ id: 2, watch_id: 8 }), hit({ id: 3, watch_id: 9, listing_id: 5003 })];
    expect(foldHits(hits, nameOf)).toEqual({ title: 'UEX monitor', body: '2 new listings on 3 watches', slug: null });
  });

  it('a hit without a price or a quality says what it has', () => {
    expect(hitLine(hit({ price: null, quality: null }))).toBe('Lorville');
    expect(foldHits([hit({ price: null }), hit({ id: 2, listing_id: 5002, price: null })], nameOf)!.body).toBe('2 new listings');
  });
});

describe('a hit’s ages', () => {
  const now = new Date('2026-12-25T12:00:00Z').getTime();

  it('says when it was listed and when it was found', () => {
    expect(hitAges(hit({ listed_at: '2026-12-25T09:00:00Z', found_at: '2026-12-25T11:58:00Z' }), now)).toBe(
      'listed 3 h ago · found 2 min ago',
    );
  });

  it('a listing without a date says only when it was found', () => {
    expect(hitAges(hit({ found_at: '2026-12-25T11:55:00Z' }), now)).toBe('found 5 min ago');
  });

  it('orders hits by when they were found, newest first; one check’s finds by the listing’s date', () => {
    const hits = [
      hit({ id: 1, found_at: '2026-12-25T10:00:00Z', listed_at: '2026-12-25T09:59:00Z' }),
      hit({ id: 2, found_at: '2026-12-25T11:00:00Z', listed_at: '2026-12-25T06:00:00Z' }),
      hit({ id: 3, found_at: '2026-12-25T11:00:00Z', listed_at: '2026-12-25T10:30:00Z' }),
      hit({ id: 4, found_at: '2026-12-25T11:00:00Z', listed_at: null }),
    ];
    expect(newestFirst(hits).map((h) => h.id)).toEqual([3, 2, 4, 1]);
  });
});
