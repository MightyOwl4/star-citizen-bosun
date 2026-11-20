/**
 * The UEX listings dialog: a fed line shows its listing and state and
 * stops in two clicks; an unfed line ties by paste — a listing that
 * disagrees with the line asks for a confirm, "tie anyway" adds the
 * feed with the measure the listing's unit implies.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UexFeedsDialog } from '@/pages/UexFeedsDialog';
import type { UexFeedRow } from '@/lib/api/uex';
import type { UexListing } from '@/lib/uex';

const M1 = '33333333-0000-4000-8000-000000000001';
const M2 = '33333333-0000-4000-8000-000000000002';

const fed: UexFeedRow = {
  id: 9,
  lens_id: 3,
  subject_uuid: M2,
  quality: 874,
  unit: 'scu',
  listing_id: 44,
  listing_slug: 'iron-y',
  listing_title: 'Iron Q874 · 3 SCU',
  listing_unit: 'scu',
  listing_quality: 874,
  listing_expires: null,
  measure: 'scu',
  wanted_stock: 3,
  wanted_at: '2026-11-19T10:00:00Z',
  pushed_stock: 3,
  pushed_at: '2026-11-19T10:00:05Z',
  error: null,
  auto: true,
  listing_location: 'CBD - Central Business District - Lorville',
  location_note: 'at lorville',
  min_stock: null,
  listing_price: 50_000,
  created_at: '',
};

// v4: the dialog reads the reconciler's wanted list; the test sets it
let wantedList: Array<{ feed: typeof fed; wanted: number | null; raw: number | null; note: string | null; held: string | null }> = [];
vi.mock('@/app/useUexWanted', () => ({
  useLensFeedWanted: () => ({ wanted: wantedList, exposure: null, ready: true }),
}));

const listing: UexListing = {
  id: 55,
  slug: 'iron-x',
  title: 'Iron Q874 (another ad)',
  location: 'Kel-To - Teasa Spaceport - Lorville',
  unit: 'box',
  quality: 874,
  in_stock: 1,
  is_sold_out: false,
  id_item: 5918,
  operation: 'sell',
  date_expiration: null,
  user_username: 'MightyOwl',
};

const addFeed = { mutate: vi.fn(), isPending: false, error: null };
const removeFeed = { mutate: vi.fn(), isPending: false, error: null };
const updateFeed = { mutate: vi.fn(), isPending: false, error: null };
const lookupListing = vi.fn(async () => listing);

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
vi.mock('@/app/settings', () => ({
  usePreferences: () => ({ uexStockRounding: 'cut', uexLensId: 3, uexLocationOnly: true, uexMinListingAuec: 0 }),
}));
vi.mock('@/lib/api/uex', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/uex')>()),
  useUexAccount: () => ({ data: { user_id: 'user-1', status: 'ok', uex_username: 'MightyOwl' } }),
  useUexFeeds: () => ({ data: [fed] }),
  useAddFeed: () => addFeed,
  useRemoveFeed: () => removeFeed,
  useUpdateFeed: () => updateFeed,
  lookupListing: () => lookupListing(),
  ownListings: async () => [],
  useOwnListings: () => ({ data: [{ ...listing, id: 77, title: 'Quantanium Q900', quality: 900 }] }),
}));

const exposure = {
  exposed: [
    { subjectUuid: M1, quality: 970, quantity: 7.4, unit: 'scu' as const },
    { subjectUuid: M2, quality: 874, quantity: 3, unit: 'scu' as const },
  ],
  withheld: [],
  trace: [],
  remaining: [],
};
const nameOf = (uuid: string) => (uuid === M1 ? 'Stileron' : 'Iron');

const mount = () =>
  render(
    <MemoryRouter>
      <UexFeedsDialog
        lensId={3}
        lensName="Ore"
        exposure={exposure}
        nameOf={nameOf}
        uexItemIdOf={() => null}
        onClose={() => {}}
      />
    </MemoryRouter>,
  );

describe('UexFeedsDialog', () => {
  beforeEach(() => {
    addFeed.mutate.mockClear();
    removeFeed.mutate.mockClear();
    updateFeed.mutate.mockClear();
    lookupListing.mockClear();
    wantedList = [{ feed: fed, wanted: 3, raw: 3, note: 'at lorville', held: null }];
  });

  it('a fed line shows its listing, synced state, and stops in two clicks', () => {
    mount();
    expect(screen.getByText('Iron Q874 · 3 SCU')).toBeInTheDocument();
    expect(screen.getByText(/3 SCU on UEX/)).toBeInTheDocument();
    expect(screen.getByText('auto')).toBeInTheDocument();
    expect(screen.getByText('at lorville')).toBeInTheDocument();
    expect(screen.getByText(/no line for: Quantanium Q900 \(Q900\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'stop feeding' }));
    expect(removeFeed.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'stop' }));
    expect(removeFeed.mutate).toHaveBeenCalledWith(9);
  });

  it('an unfed line ties by paste; a quality mismatch asks first and ties with the listing’s measure', async () => {
    mount();
    const input = screen.getByLabelText('listing URL or id');
    fireEvent.change(input, { target: { value: '55' } });
    fireEvent.click(screen.getByRole('button', { name: 'feed' }));
    await waitFor(() => expect(screen.getByText('the listing says Q874, the line is Q970')).toBeInTheDocument());
    expect(addFeed.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'tie anyway' }));
    expect(addFeed.mutate).toHaveBeenCalledWith({
      lensId: 3,
      subjectUuid: M1,
      quality: 970,
      unit: 'scu',
      listing,
      measure: 'boxes',
    });
  });

  it('v4: a held listing says why; the listing’s own minimum commits on Enter', () => {
    wantedList = [{ feed: fed, wanted: 0, raw: 3, note: 'at lorville', held: 'under the 15 SCU minimum' }];
    mount();
    expect(screen.getByText('held — under the 15 SCU minimum')).toBeInTheDocument();
    const min = screen.getByLabelText('minimum stock');
    fireEvent.change(min, { target: { value: '15' } });
    fireEvent.keyDown(min, { key: 'Enter' });
    expect(updateFeed.mutate).toHaveBeenCalledWith({ id: 9, patch: { min_stock: 15 } });
    // clearing it falls back to the value floor
    fireEvent.change(min, { target: { value: '' } });
    fireEvent.blur(min);
    // the row still says null, so clearing a null is no write
    expect(updateFeed.mutate).toHaveBeenCalledTimes(1);
  });

  it('noise in the tie field is refused before any lookup', () => {
    mount();
    fireEvent.change(screen.getByLabelText('listing URL or id'), { target: { value: 'iron' } });
    fireEvent.click(screen.getByRole('button', { name: 'feed' }));
    expect(screen.getByText('paste the listing’s URL or its id')).toBeInTheDocument();
    expect(lookupListing).not.toHaveBeenCalled();
  });
});
