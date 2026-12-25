/**
 * Trade → UEX monitor (072): watches listed with what they found,
 * hits opening UEX, unseen hits marked seen once, a pasted UEX link
 * filling the form, and the tier's limit said before the database
 * has to refuse.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UexMonitorView } from '@/pages/UexMonitorView';
import type { TierClaim, UexWatch, WatchHit } from '@/lib/uexWatch';

const DAY = 24 * 60 * 60_000;
// fixed once: computed per render it could land a millisecond after the view's own clock
const FEED_READ_AT = new Date(Date.now() - 40_000).toISOString();
const watch = (over: Partial<UexWatch> = {}): UexWatch => ({
  id: 7, name: null, uex_item_id: 101, item_uuid: 'iron-uuid', words: null, operation: 'sell',
  quality_min: 950, id_category: null, quality_max: null, price_max: null, id_star_system: null, pace_min: 30,
  expires_at: new Date(Date.now() + 6 * DAY).toISOString(), created_at: '2026-12-25T10:00:00Z', ...over,
});
const hit = (over: Partial<WatchHit> = {}): WatchHit => ({
  id: 1, watch_id: 7, listing_id: 5001, slug: 'wts-iron-abc', title: 'WTS Iron 1000q', operation: 'sell',
  quality: 1000, price: 4200, unit: 'scu', currency: 'aUEC', location: 'Lorville',
  listed_at: null, found_at: new Date(Date.now() - 5 * 60_000).toISOString(), seen_at: '2026-12-25T11:00:00Z', ...over,
});

let watches: UexWatch[] = [];
let hits: WatchHit[] = [];
let claim: TierClaim = { tier: 1, account_days: 3, holds: false, active_weeks: 0, desktop_weeks: 0 };
const markSeen = { mutate: vi.fn() };
const save = { mutateAsync: vi.fn(async (_: unknown) => undefined), isPending: false };
const setRunning = { mutate: vi.fn() };
const remove = { mutate: vi.fn() };

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/api/uexWatches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/uexWatches')>()),
  useUexWatches: () => ({ data: watches, isLoading: false }),
  useUexHits: () => ({ data: hits }),
  useUexTier: () => ({ data: claim }),
  useUexFeedState: () => ({ data: { read_at: FEED_READ_AT, ok: true } }),
  useMarkHitsSeen: () => markSeen,
  useSaveWatch: () => save,
  useSetWatchRunning: () => setRunning,
  useRemoveWatch: () => remove,
}));

const goods = [
  { uuid: 'iron-uuid', name: 'Iron', uexItemId: 101 },
  { uuid: 'gold-uuid', name: 'Gold', uexItemId: 102 },
];

beforeEach(() => {
  watches = [];
  hits = [];
  claim = { tier: 1, account_days: 3, holds: false, active_weeks: 0, desktop_weeks: 0 };
  vi.clearAllMocks();
});

describe('UexMonitorView', () => {
  it('lists a watch with its pace, its time left and what it found, linked to UEX', () => {
    watches = [watch()];
    hits = [hit()];
    render(<UexMonitorView goods={goods} />);
    expect(screen.getByText('Iron · q950+ · for sale')).toBeInTheDocument();
    expect(screen.getByText(/every 30 min/)).toBeInTheDocument();
    expect(screen.getByText(/^5 d 2\d h left$|^6 d left$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'WTS Iron 1000q' })).toHaveAttribute(
      'href',
      'https://uexcorp.space/marketplace/item/info/wts-iron-abc/',
    );
    expect(screen.getByText('q1000 · 4,200 aUEC/scu · Lorville')).toBeInTheDocument();
    const open = screen.getByRole('link', { name: /Open in UEX/ });
    expect(open.getAttribute('href')).toContain('id_item=101');
    expect(open.getAttribute('href')).toContain('quality_start=950');
    expect(screen.getByText(/Tier 1 · 1 of 3 watches/)).toBeInTheDocument();
    expect(screen.getByText(/UEX read 4\d s ago/)).toBeInTheDocument();
    // nothing unseen: nothing to tell the database
    expect(markSeen.mutate).not.toHaveBeenCalled();
  });

  it('marks what is new as seen, once, and keeps it marked new on screen', () => {
    watches = [watch()];
    hits = [hit({ id: 1, seen_at: null }), hit({ id: 2, listing_id: 5002, title: 'WTS Iron 990q', seen_at: null }), hit({ id: 3, listing_id: 5003, title: 'older' })];
    const { rerender } = render(<UexMonitorView goods={goods} />);
    expect(markSeen.mutate).toHaveBeenCalledTimes(1);
    expect(markSeen.mutate).toHaveBeenCalledWith([1, 2]);
    expect(screen.getAllByText('new')).toHaveLength(2);
    // the refetch brings them back as seen: still shown as new, not told again
    hits = hits.map((h) => ({ ...h, seen_at: h.seen_at ?? '2026-12-25T12:00:00Z' }));
    rerender(<UexMonitorView goods={goods} />);
    expect(markSeen.mutate).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('new')).toHaveLength(2);
  });

  it('a lapsed watch says so and Renew starts it again; a running one can pause', () => {
    watches = [watch({ id: 8, expires_at: new Date(Date.now() - DAY).toISOString() }), watch({ id: 9 })];
    render(<UexMonitorView goods={goods} />);
    expect(screen.getByText('lapsed — not watching')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Renew — start again' }));
    expect(setRunning.mutate).toHaveBeenCalledWith({ id: 8, running: true });
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(setRunning.mutate).toHaveBeenCalledWith({ id: 9, running: false });
    expect(screen.getAllByText(/Nothing new yet/)).toHaveLength(2);
  });

  it('a pasted UEX link fills the form, and Watch saves it', async () => {
    render(<UexMonitorView goods={goods} />);
    expect(screen.getByText(/No watches yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ New watch' }));
    fireEvent.change(screen.getByPlaceholderText(/uexcorp\.space\/marketplace/), {
      target: {
        value: 'https://uexcorp.space/marketplace/home/?search=pristine&type=item&id_item=102&quality_start=1000&sort=date_desc',
      },
    });
    expect(screen.getByText('Read. Not carried over: sort.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('a material or an item…')).toHaveValue('Gold');
    expect(screen.getByPlaceholderText(/every word must be there/)).toHaveValue('pristine');
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(save.mutateAsync).toHaveBeenCalledTimes(1));
    expect(save.mutateAsync.mock.calls[0][0]).toEqual({
      id: undefined,
      draft: {
        name: null, uex_item_id: 102, item_uuid: 'gold-uuid', words: 'pristine', operation: 'sell',
        quality_min: 1000, id_category: null, quality_max: null, price_max: null, id_star_system: null, pace_min: 30,
      },
    });
  });

  it('a link that cannot be a watch says why and saves nothing', () => {
    render(<UexMonitorView goods={goods} />);
    fireEvent.click(screen.getByRole('button', { name: '+ New watch' }));
    fireEvent.change(screen.getByPlaceholderText(/uexcorp\.space\/marketplace/), {
      target: { value: 'https://uexcorp.space/marketplace/home/?search=escort&type=services' },
    });
    expect(screen.getByText(/Only goods can be watched/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Pick a good/);
    expect(save.mutateAsync).not.toHaveBeenCalled();
  });

  it('the immediate pace is tier 3’s; the database’s refusal is said in words', async () => {
    watches = [watch()];
    render(<UexMonitorView goods={goods} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const pace = screen.getByTitle(/How often this watch is checked/);
    expect(within(pace).getByRole('option', { name: 'immediate (tier 3)' })).toBeDisabled();
    save.mutateAsync.mockRejectedValueOnce(new Error('watch limit reached: 3 watches at tier 1'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('You have the 3 watches tier 1 allows.'));
    expect(save.mutateAsync.mock.calls[0][0]).toMatchObject({ id: 7, draft: { uex_item_id: 101, quality_min: 950 } });
  });

  it('at the tier’s limit a new watch cannot be started', () => {
    watches = [watch({ id: 1 }), watch({ id: 2 }), watch({ id: 3 })];
    render(<UexMonitorView goods={goods} />);
    expect(screen.getByRole('button', { name: '+ New watch' })).toBeDisabled();
    expect(screen.getByText(/Tier 1 · 3 of 3 watches/)).toBeInTheDocument();
  });
});
