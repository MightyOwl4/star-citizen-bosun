/**
 * 045: UEX listings fed by lens lines — the network half.
 *
 * Three parties: the public UEX listing lookup (browser-direct, no
 * token, CORS open), the relay edge function `uex` (holds Bosun's
 * app token, encrypts and keeps the player's secret key, pushes the
 * stock) and our own tables (`uex_accounts`, read without the key
 * column; `uex_feeds`, the ties). The feeds' `wanted_*` columns are
 * the client's; `pushed_*`/`error` are the relay's (00086).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';
import { listingPrice, type FeedMeasure, type ListingRef, type UexListing } from '@/lib/uex';

export const UEX_PUBLIC = 'https://api.uexcorp.uk/2.0';

// ---- the account (no key) ------------------------------------------------

export interface UexAccountRow {
  user_id: string;
  uex_user_id: number | null;
  uex_username: string | null;
  /** 'ok' or the UEX status the last check or push answered with */
  status: string;
  checked_at: string;
  pushes_day: string | null;
  pushes_today: number;
}

const ACCOUNT_COLS = 'user_id, uex_user_id, uex_username, status, checked_at, pushes_day, pushes_today';

export function useUexAccount(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.uexAccount(userId),
    enabled,
    queryFn: async (): Promise<UexAccountRow | null> => {
      const { data, error } = await supabase
        .from('uex_accounts')
        .select(ACCOUNT_COLS)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as UexAccountRow | null;
    },
  });
}

// ---- the relay -----------------------------------------------------------

export interface RelayAnswer {
  ok: boolean;
  status: string;
  /** ping: Bosun's app token reaches UEX / the at-rest key is set */
  token_ok?: boolean;
  key_set?: boolean;
  /** the relay runs off the production flag: UEX validated, wrote nothing */
  dry_run?: boolean;
  username?: string | null;
  rsi_verified?: boolean;
  unchanged?: boolean;
  feed?: UexFeedRow;
}

/** the UEX statuses in the owner's words */
export const UEX_STATUS_TEXT: Record<string, string> = {
  ok: 'ok',
  invalid_secret_key: 'UEX does not recognise this key',
  missing_secret_key: 'no key on file — paste it in Settings',
  user_not_found: 'UEX knows no account with this key',
  user_not_allowed: 'UEX has disabled this account for the marketplace',
  user_not_verified: 'the UEX account is not RSI-verified',
  listing_not_found: 'the listing is gone, or not yours to manage',
  missing_id: 'no listing id',
  invalid_in_stock: 'UEX refused the number',
  service_unavailable: 'the UEX marketplace is under maintenance',
  uex_unreachable: 'UEX did not answer',
  push_cap_reached: 'today’s push cap is reached',
  requests_limit_reached: 'UEX rate limit reached — try later',
  not_signed_in: 'sign in again',
  relay_failed: 'the relay failed',
  store_failed: 'the relay could not store the result',
};

export const statusText = (status: string): string => UEX_STATUS_TEXT[status] ?? status;

/** a status the relay itself produced — not UEX's verdict on anything */
export const isRelayStatus = (status: string): boolean =>
  ['not_signed_in', 'relay_failed', 'store_failed', 'read_failed', 'uex_unreachable', 'push_cap_reached', 'body_not_json', 'unknown_action', 'nothing_wanted', 'feed_not_found'].includes(status);

async function relay(body: Record<string, unknown>): Promise<RelayAnswer> {
  const { data, error } = await supabase.functions.invoke<RelayAnswer>('uex', { body });
  if (error) {
    // a non-2xx carries the relay's JSON in the error's context
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = (await ctx.json()) as RelayAnswer;
        if (parsed && typeof parsed.status === 'string') return parsed;
      } catch {
        /* fall through to the generic error */
      }
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('empty answer from the relay');
  return data;
}

/** is the relay wired (app token, at-rest key, dry run) — the
 * settings page's self-test, nothing stored */
export function useRelayPing(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.uexAccount(userId), 'ping'] as const,
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: () => relay({ action: 'ping' }),
  });
}

/** paste → UEX check → stored encrypted; the answer names the handle */
export function useCheckUexKey() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: (secretKey: string) => relay({ action: 'check', secret_key: secretKey.trim() }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.uexAccount(userId) }),
  });
}

/** forget = delete the row; feeds stay, paused */
export function useForgetUexKey() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      const r = await supabase.from('uex_accounts').delete().eq('user_id', userId).select('user_id');
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.uexAccount(userId) }),
  });
}

/** the push: the relay reads the row's wanted_stock and talks to UEX;
 * `force` pushes even when UEX already has the number (v3) */
export function pushFeed(feedId: number, force = false): Promise<RelayAnswer> {
  return relay({ action: 'push', feed_id: feedId, ...(force ? { force: true } : {}) });
}

/** v3 "Show listings": the check the owner asks for, remembered for
 * this tab's session (no expiry, never collected) — `refetch()` runs it */
export function useListingsCheck(username: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.uexFeeds(userId), 'check', username ?? ''] as const,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => ownListings(username ?? ''),
  });
}

export interface ForcePushMemo {
  /** the numbers pushed, as the button's signature */
  sig: string;
  at: string;
  note: string;
}

/** v3 "Update stock": what the last forced round pushed, kept for this
 * tab's session in the query cache (set with `setForcePushMemo`) */
export function useForcePushMemo() {
  const userId = currentUserId();
  return useQuery<ForcePushMemo | null>({
    queryKey: [...queryKeys.uexFeeds(userId), 'forcePush'] as const,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
    initialData: null,
    queryFn: () => null,
  });
}
export const forcePushMemoKey = (userId: string) => [...queryKeys.uexFeeds(userId), 'forcePush'] as const;

// ---- the feeds -----------------------------------------------------------

export interface UexFeedRow {
  id: number;
  lens_id: number;
  subject_uuid: string;
  quality: number | null;
  unit: 'scu' | 'count';
  listing_id: number;
  listing_slug: string | null;
  listing_title: string | null;
  listing_unit: string | null;
  listing_quality: number | null;
  listing_expires: string | null;
  measure: FeedMeasure;
  wanted_stock: number | null;
  wanted_at: string | null;
  pushed_stock: number | null;
  pushed_at: string | null;
  error: string | null;
  /** v2: made by the matcher (pruned by it when the listing goes) */
  auto: boolean;
  /** v2: the listing's free-text place and what the matcher made of it */
  listing_location: string | null;
  location_note: string | null;
  /** v4: the owner's floor for this listing in `measure` (null = the
   * value floor preference applies) and the listing's own price */
  min_stock: number | null;
  listing_price: number | null;
  created_at: string;
}

const FEED_COLS =
  'id, lens_id, subject_uuid, quality, unit, listing_id, listing_slug, listing_title, listing_unit, listing_quality, listing_expires, measure, wanted_stock, wanted_at, pushed_stock, pushed_at, error, auto, listing_location, location_note, min_stock, listing_price, created_at';

/** numeric comes back as a string from PostgREST */
const feedRow = (r: Record<string, unknown>): UexFeedRow =>
  ({ ...r, listing_price: r.listing_price === null ? null : Number(r.listing_price) }) as UexFeedRow;

/** every feed of the user — one read serves the dialog and the reconciler */
export function useUexFeeds(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.uexFeeds(userId),
    enabled,
    queryFn: async (): Promise<UexFeedRow[]> => {
      const { data, error } = await supabase
        .from('uex_feeds')
        .select(FEED_COLS)
        .eq('user_id', userId)
        .order('created_at');
      if (error) throw new Error(error.message);
      return (data ?? []).map(feedRow);
    },
  });
}

export interface NewFeed {
  lensId: number;
  subjectUuid: string;
  quality: number | null;
  unit: 'scu' | 'count';
  listing: UexListing;
  measure: FeedMeasure;
  /** v2: the matcher's row, not the owner's */
  auto?: boolean;
}

const listingCols = (l: UexListing) => ({
  listing_id: l.id,
  listing_slug: l.slug,
  listing_title: l.title.slice(0, 160),
  listing_unit: l.unit,
  listing_quality: l.quality,
  listing_expires: l.date_expiration === null ? null : new Date(l.date_expiration * 1000).toISOString(),
  listing_location: l.location === null ? null : l.location.slice(0, 200),
  listing_price: listingPrice(l),
});

/** v4: what the live listing says that the row does not — the matcher
 * refreshes price, title, place and expiry on the UEX lens */
export function listingDrift(row: UexFeedRow, l: UexListing): FeedPatch | null {
  const cols = listingCols(l);
  const patch: FeedPatch = {};
  if (cols.listing_title !== (row.listing_title ?? '')) patch.listing_title = cols.listing_title;
  if (cols.listing_location !== row.listing_location) patch.listing_location = cols.listing_location;
  if (cols.listing_price !== row.listing_price) patch.listing_price = cols.listing_price;
  if (cols.listing_expires !== row.listing_expires) patch.listing_expires = cols.listing_expires;
  return Object.keys(patch).length === 0 ? null : patch;
}

export function useAddFeed() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (input: NewFeed): Promise<UexFeedRow> => {
      const r = await supabase
        .from('uex_feeds')
        .insert({
          lens_id: input.lensId,
          subject_uuid: input.subjectUuid,
          quality: input.quality,
          unit: input.unit,
          measure: input.measure,
          auto: input.auto ?? false,
          ...listingCols(input.listing),
        })
        .select(FEED_COLS)
        .single();
      if (r.error) throw new Error(r.error.message);
      return feedRow(r.data);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.uexFeeds(userId) }),
  });
}

export function useRemoveFeed() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const r = await supabase.from('uex_feeds').delete().eq('id', id).select('id');
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.uexFeeds(userId) }),
  });
}

/** the client's half of the row: the measure, or what the lookup showed */
export interface FeedPatch {
  measure?: FeedMeasure;
  listing_title?: string | null;
  listing_unit?: string | null;
  listing_quality?: number | null;
  listing_expires?: string | null;
  listing_location?: string | null;
  location_note?: string | null;
  /** v4 */
  min_stock?: number | null;
  listing_price?: number | null;
}

export function useUpdateFeed() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: FeedPatch }): Promise<void> => {
      const r = await supabase.from('uex_feeds').update(patch).eq('id', id).select('id');
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.uexFeeds(userId) }),
  });
}

/**
 * The reconciler's write: what the lens releases now, as the integer
 * the listing counts. Returns the rows written so the caller pokes
 * the relay for exactly those. No invalidation here — the relay's
 * answer carries the row and the caller settles the cache.
 */
export async function writeWanted(
  updates: Array<{ id: number; wanted: number; note?: string | null }>,
): Promise<number[]> {
  const at = new Date().toISOString();
  const done: number[] = [];
  for (const u of updates) {
    const r = await supabase
      .from('uex_feeds')
      .update({ wanted_stock: u.wanted, wanted_at: at, ...(u.note === undefined ? {} : { location_note: u.note }) })
      .eq('id', u.id)
      .select('id');
    if (r.error) throw new Error(r.error.message);
    done.push(u.id);
  }
  return done;
}

// ---- our catalog → UEX item ids -----------------------------------------

/** subject uuid → UEX item id, from the price sync's rows; a line
 * whose subject the sync never saw has null and skips the item check */
export function useUexItemIds() {
  return useQuery({
    queryKey: queryKeys.prices.uexItemIds,
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<Map<string, number>> => {
      const rows = await fetchAllPages<{ item_uuid: string; uex_item_id: number }>((from, to) =>
        supabase
          .from('market_price_averages')
          .select('item_uuid, uex_item_id')
          .not('item_uuid', 'is', null)
          .order('uex_item_id')
          .order('quality_tier')
          .order('operation')
          .range(from, to),
      );
      return new Map(rows.map((r) => [r.item_uuid, r.uex_item_id]));
    },
  });
}

// ---- the public listing lookup ------------------------------------------

interface RawListing {
  id: number;
  slug?: string | null;
  title?: string | null;
  location?: string | null;
  unit?: string | null;
  quality?: number | string | null;
  in_stock?: number | string | null;
  is_sold_out?: number | boolean | null;
  id_item?: number | null;
  operation?: string | null;
  date_expiration?: number | null;
  user_username?: string | null;
  /** per `unit`, a numeric string ("2000000") */
  price?: string | number | null;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const toListing = (r: RawListing): UexListing => ({
  id: r.id,
  slug: r.slug ?? '',
  title: r.title ?? '',
  location: r.location ?? null,
  unit: r.unit ?? null,
  quality: num(r.quality),
  in_stock: num(r.in_stock) ?? 0,
  is_sold_out: r.is_sold_out === 1 || r.is_sold_out === true,
  id_item: r.id_item ?? null,
  operation: r.operation ?? null,
  date_expiration: r.date_expiration ?? null,
  user_username: r.user_username ?? null,
  price: r.price ?? null,
});

async function publicListings(query: string): Promise<UexListing[]> {
  // no-store: UEX answers with a day-long max-age; a fresh listing
  // must show up on the next read, not tomorrow
  const res = await fetch(`${UEX_PUBLIC}/marketplace_listings?${query}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`UEX answered ${res.status}`);
  const body = (await res.json()) as { status?: string; data?: RawListing[] | RawListing | false | null };
  if (body.status !== 'ok') throw new Error(body.status ?? 'UEX answered oddly');
  // a list for ?username=, ONE OBJECT for ?id= / ?slug= (seen
  // 2026-12-08; it was a list in November) — both are taken
  if (Array.isArray(body.data)) return body.data.map(toListing);
  if (body.data && typeof body.data === 'object' && typeof body.data.id === 'number') return [toListing(body.data)];
  // an id UEX does not know answers `data: false`
  if (!body.data) return [];
  throw new Error('UEX answered oddly');
}

/** one listing by id or slug; null when UEX has none */
export async function lookupListing(ref: ListingRef): Promise<UexListing | null> {
  const q = 'id' in ref ? `id=${ref.id}` : `slug=${encodeURIComponent(ref.slug)}`;
  const rows = await publicListings(q);
  return rows[0] ?? null;
}

/** the player's own live listings, newest first (UEX caps the list at 100) */
export async function ownListings(username: string): Promise<UexListing[]> {
  const rows = await publicListings(`username=${encodeURIComponent(username)}`);
  return rows.sort((a, b) => b.id - a.id);
}

/** v2: the live listings behind the matcher — one read for the dialog
 * and the reconciler; refetched on focus, every five minutes at most */
export function useOwnListings(username: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: [...queryKeys.uexFeeds(userId), 'listings', username ?? ''] as const,
    enabled: username !== null && username !== '',
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: () => ownListings(username ?? ''),
  });
}
