/**
 * The UEX feed reconciler writes a feed's wanted stock only when the
 * lens's release differs from the row, pokes the relay once per
 * written row, and rests: an unchanged release, a feed already at
 * the wanted number, or a boxes feed without box data writes nothing.
 * v2: on the UEX lens the matcher ties live listings to lines by
 * itself, and a listing counts only the stock at its own place.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UexFeedSync } from '@/app/UexFeedSync';
import type { UexFeedRow } from '@/lib/api/uex';
import type { UexListing } from '@/lib/uex';

const M1 = '33333333-0000-4000-8000-000000000001';
const LORVILLE = '44444444-0000-4000-8000-000000000001';
const TEASA = '44444444-0000-4000-8000-000000000002';
const RUIN = '44444444-0000-4000-8000-000000000003';

const feed = (over: Partial<UexFeedRow> = {}): UexFeedRow => ({
  id: 7,
  lens_id: 3,
  subject_uuid: M1,
  quality: 970,
  unit: 'scu',
  listing_id: 55,
  listing_slug: 'iron-x',
  listing_title: 'Iron Q970',
  listing_unit: 'scu',
  listing_quality: 970,
  listing_expires: null,
  measure: 'scu',
  wanted_stock: 5,
  wanted_at: null,
  pushed_stock: 5,
  pushed_at: null,
  error: null,
  auto: false,
  listing_location: null,
  location_note: null,
  min_stock: null,
  listing_price: null,
  created_at: '',
  ...over,
});

const listing = (over: Partial<UexListing> = {}): UexListing => ({
  id: 55,
  slug: 'iron-x',
  title: 'Stileron Q970',
  location: null,
  unit: 'scu',
  quality: 970,
  in_stock: 5,
  is_sold_out: false,
  id_item: 777,
  operation: 'sell',
  date_expiration: null,
  user_username: 'owl',
  ...over,
});

let feeds: UexFeedRow[] = [];
let listings: UexListing[] = [];
let prefs = { uexStockRounding: 'cut', uexLensId: null as number | null, uexStashLensId: null as number | null, uexLocationOnly: false, uexMinListingAuec: 0 };
const trace = {
  exposed: [{ subjectUuid: M1, quality: 970, quantity: 7.4, unit: 'scu' as const }],
  withheld: [],
  trace: [
    { row: { holdingId: 1, subjectUuid: M1, quality: 970, quantity: 4.4, unit: 'scu' }, steps: [{ action: 'exposed', quantity: 4.4 }] },
    { row: { holdingId: 2, subjectUuid: M1, quality: 970, quantity: 3, unit: 'scu' }, steps: [{ action: 'exposed', quantity: 3 }] },
  ],
  remaining: [],
};
let exposure = trace;
const writeWanted = vi.fn(async (u: Array<{ id: number; wanted: number; note?: string | null }>) => u.map((x) => x.id));
const pushFeed = vi.fn(async (_id: number) => ({ ok: true, status: 'ok' }));
const addFeed = { mutateAsync: vi.fn(async () => feed()) };
const removeFeed = { mutateAsync: vi.fn(async () => undefined) };
const updateFeed = { mutateAsync: vi.fn(async () => undefined) };

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
vi.mock('@/app/gameVersion', () => ({ useGameVersion: () => ({ selected: { id: 14 } }) }));
vi.mock('@/app/settings', () => ({ usePreferences: () => prefs }));
let viewReady = true;
let viewKind: 'materials' | 'items' = 'materials';
vi.mock('@/lib/api/lensView', () => ({
  useLensView: () => ({ exposure, ready: viewReady, kind: viewKind }),
}));
// 071: what the UEX wishes can craft — nothing unless a test says so
const NO_WISHES = { extra: new Map<string, number>(), lines: [] as Array<{ subjectUuid: string; quality: number; unit: 'count'; units: number }>, byEntry: new Map(), bySet: new Map(), shortfalls: [] };
let wishes = { report: NO_WISHES, ready: true, any: false };
vi.mock('@/app/useUexWishes', () => ({ useUexWishes: () => wishes }));
vi.mock('@/lib/api/crafting', () => ({
  useMaterials: () => ({ data: [{ uuid: M1, name: 'Stileron' }] }),
  useItems: () => ({ data: [] }),
  useLocations: () => ({
    data: [
      { uuid: LORVILLE, name: 'Lorville', parent_name: 'Hurston' },
      { uuid: TEASA, name: 'Teasa Spaceport', parent_name: 'Lorville' },
      { uuid: RUIN, name: 'Ruin Station', parent_name: 'Pyro' },
    ],
  }),
}));
vi.mock('@/lib/api/materials', () => ({
  useHoldings: () => ({
    data: [
      { id: 1, location_uuid: TEASA },
      { id: 2, location_uuid: RUIN },
    ],
  }),
}));
vi.mock('@/lib/api/uex', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/uex')>()),
  useUexAccount: () => ({ data: { user_id: 'user-1', status: 'ok', uex_username: 'owl' } }),
  useUexFeeds: () => ({ data: feeds }),
  useUexItemIds: () => ({ data: new Map([[M1, 777]]) }),
  useOwnListings: (username: string | null) => ({ data: username ? listings : undefined }),
  useAddFeed: () => addFeed,
  useRemoveFeed: () => removeFeed,
  useUpdateFeed: () => updateFeed,
  writeWanted: (u: Array<{ id: number; wanted: number; note?: string | null }>) => writeWanted(u),
  pushFeed: (id: number) => pushFeed(id),
}));

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <UexFeedSync />
    </QueryClientProvider>,
  );
}

describe('UexFeedSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeWanted.mockClear();
    pushFeed.mockClear();
    addFeed.mutateAsync.mockClear();
    removeFeed.mutateAsync.mockClear();
    updateFeed.mutateAsync.mockClear();
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: null, uexLocationOnly: false, uexMinListingAuec: 0 };
    listings = [];
    exposure = trace;
    viewReady = true;
    viewKind = 'materials';
    wishes = { report: NO_WISHES, ready: true, any: false };
  });
  afterEach(() => vi.useRealTimers());

  it('writes the whole-SCU release and pokes the relay once, then rests', async () => {
    feeds = [feed()];
    const view = mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledTimes(1);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 7, note: null }]);
    expect(pushFeed).toHaveBeenCalledWith(7);
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <UexFeedSync />
      </QueryClientProvider>,
    );
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledTimes(1);
  });

  it('a feed already at the wanted number writes nothing', async () => {
    feeds = [feed({ wanted_stock: 7, pushed_stock: 7 })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).not.toHaveBeenCalled();
    expect(pushFeed).not.toHaveBeenCalled();
  });

  it('a feed written but never answered (a lost relay call) is poked again without a write, once per pass', async () => {
    // BOSUN-J 2026-11-21: wanted_stock 7 landed, the POST to the relay
    // got no response; pushed stayed 3, error null — "wants 7 · UEX
    // has 3" for good, since the number no longer drifted
    feeds = [feed({ wanted_stock: 7, pushed_stock: 3, error: null })];
    const view = mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).not.toHaveBeenCalled();
    expect(pushFeed).toHaveBeenCalledTimes(1);
    expect(pushFeed).toHaveBeenCalledWith(7);
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <UexFeedSync />
      </QueryClientProvider>,
    );
    await vi.advanceTimersByTimeAsync(1600);
    expect(pushFeed).toHaveBeenCalledTimes(1);
  });

  it('a feed UEX refused is not poked again by itself', async () => {
    feeds = [feed({ wanted_stock: 7, pushed_stock: 3, error: 'invalid_in_stock' })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).not.toHaveBeenCalled();
    expect(pushFeed).not.toHaveBeenCalled();
  });

  it('a line the lens no longer exposes is pushed as 0', async () => {
    feeds = [feed({ subject_uuid: '33333333-0000-4000-8000-000000000002', wanted_stock: 4 })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 0, note: null }]);
  });

  it('a boxes feed without box data has nothing honest to push', async () => {
    feeds = [feed({ measure: 'boxes', wanted_stock: 2 })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).not.toHaveBeenCalled();
  });

  it('counts the boxes when the trace has them', async () => {
    feeds = [feed({ measure: 'boxes', wanted_stock: 2 })];
    exposure = {
      ...trace,
      trace: [
        {
          row: { holdingId: 1, subjectUuid: M1, quality: 970, quantity: 7.4, unit: 'scu' },
          steps: [],
          boxes: {
            held: 7.4,
            locked: 0,
            bound: 0,
            exposed: [
              { capacity: 2, fill: 2, count: 3 },
              { capacity: 1, fill: 1, count: 1 },
              { capacity: 1, fill: 0.4, count: 1 },
            ],
            free: [],
          },
        },
      ],
    } as unknown as typeof trace;
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 5, note: null }]);
  });

  it('v2: a listing at Lorville counts only the Lorville stock, and says so', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: null, uexLocationOnly: true, uexMinListingAuec: 0 };
    feeds = [feed({ listing_location: 'Kel-To - Teasa Spaceport - Lorville' })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    // holding 1 sits at Teasa Spaceport under Lorville (4.4), holding 2 at Ruin Station
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 4, note: 'at lorville' }]);
  });

  it('v2: a place Bosun does not know gets the whole release, and says so', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: null, uexLocationOnly: true, uexMinListingAuec: 0 };
    feeds = [feed({ listing_location: 'Somewhere - Nowhere' })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 7, note: 'place not recognised — whole release' }]);
  });

  it('v2: on the UEX lens the matcher ties a live listing to its line and prunes a gone one', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: 3, uexStashLensId: null, uexLocationOnly: false, uexMinListingAuec: 0 };
    listings = [listing()];
    feeds = [feed({ id: 8, listing_id: 99, subject_uuid: 'other', auto: true, wanted_stock: 0, pushed_stock: 0 })];
    mount();
    await vi.advanceTimersByTimeAsync(1200);
    expect(addFeed.mutateAsync).toHaveBeenCalledTimes(1);
    expect(addFeed.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ lensId: 3, subjectUuid: M1, quality: 970, unit: 'scu', measure: 'scu', auto: true }),
    );
    expect(removeFeed.mutateAsync).toHaveBeenCalledWith(8);
  });

  it('v4: a listing under the value floor is pushed as sold out; its own minimum overrides', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: null, uexLocationOnly: false, uexMinListingAuec: 1_000_000 };
    // 7 SCU × 100k = 700k < 1M
    feeds = [feed({ listing_price: 100_000 })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 0, note: null }]);
    writeWanted.mockClear();
    // the owner says 5 SCU is enough for this ad
    feeds = [feed({ listing_price: 100_000, min_stock: 5, wanted_stock: 0, pushed_stock: 0 })];
    mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(writeWanted).toHaveBeenCalledWith([{ id: 7, wanted: 7, note: null }]);
  });

  it('v4: on the UEX lens a fed listing whose price moved refreshes its row', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: 3, uexStashLensId: null, uexLocationOnly: false, uexMinListingAuec: 0 };
    listings = [listing({ price: '250000' })];
    feeds = [feed({ wanted_stock: 7, pushed_stock: 7, listing_price: 100_000, listing_title: 'Stileron Q970' })];
    mount();
    await vi.advanceTimersByTimeAsync(1200);
    expect(addFeed.mutateAsync).not.toHaveBeenCalled();
    expect(updateFeed.mutateAsync).toHaveBeenCalledWith({ id: 7, patch: { listing_price: 250_000 } });
  });

  it('050: the UEX stash lens matches gear listings too, and an unready shelf writes nothing', async () => {
    // lens 3 is the STASH UEX lens here: the matcher runs on it
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: 3, uexLocationOnly: false, uexMinListingAuec: 0 };
    listings = [listing()];
    feeds = [];
    // the Stash has not answered: an empty exposure must not tie or prune
    viewReady = false;
    const first = mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(addFeed.mutateAsync).not.toHaveBeenCalled();
    expect(writeWanted).not.toHaveBeenCalled();
    first.unmount();
    viewReady = true;
    mount();
    await vi.advanceTimersByTimeAsync(1200);
    expect(addFeed.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ lensId: 3, auto: true }));
  });

  it('071: an item a UEX wish can craft ties its listing with none held, and waits for the count', async () => {
    prefs = { uexStockRounding: 'cut', uexLensId: null, uexStashLensId: 3, uexLocationOnly: false, uexMinListingAuec: 0 };
    viewKind = 'items';
    exposure = { exposed: [], withheld: [], trace: [], remaining: [] };
    listings = [listing({ unit: 'unit', quality: 874 })];
    feeds = [];
    const craftable = {
      ...NO_WISHES,
      extra: new Map([[`${M1}:874:count`, 2]]),
      lines: [{ subjectUuid: M1, quality: 874, unit: 'count' as const, units: 2 }],
    };
    // the wishlist has not answered: nothing is tied on half a picture
    wishes = { report: NO_WISHES, ready: false, any: true };
    const first = mount();
    await vi.advanceTimersByTimeAsync(1600);
    expect(addFeed.mutateAsync).not.toHaveBeenCalled();
    first.unmount();
    wishes = { report: craftable, ready: true, any: true };
    mount();
    await vi.advanceTimersByTimeAsync(1200);
    expect(addFeed.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ lensId: 3, auto: true, subjectUuid: M1, quality: 874 }),
    );
  });
});
