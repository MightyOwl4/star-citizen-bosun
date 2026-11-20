/**
 * 045 v4: the public listing lookup keeps the price — the value floor's
 * only input. 0.16.1 dropped it in the mapper and no listing was ever
 * under the floor.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookupListing } from '@/lib/api/uex';
import { listingPrice } from '@/lib/uex';

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));

const raw = {
  id: 180260,
  slug: 'stileron-q517-abc',
  title: 'Stileron Q517',
  unit: 'scu',
  price: '350000',
  location: 'Ruin Station - Pyro',
  is_sold_out: 0,
  quality: 517,
  in_stock: 2,
  id_item: 1234,
  operation: 'sell',
  date_expiration: 1803049089,
  user_username: 'MightyOwl4',
};

describe('the public listing lookup', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the price (a numeric string) and the fields the feeds use', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: 'ok', data: [raw] }) })),
    );
    const l = await lookupListing({ id: 180260 });
    expect(l).not.toBeNull();
    expect(l?.price).toBe('350000');
    expect(listingPrice(l!)).toBe(350_000);
    expect(l?.location).toBe('Ruin Station - Pyro');
    expect(l?.is_sold_out).toBe(false);
  });
});
