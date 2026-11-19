# 045 — Plan

*Spec accepted 2026-11-19. Scope: supabase (one migration, one edge
function), web (settings page, lens dialog, a reconciler, an API
module). No desktop; tools only gets the RLS audit list update.
Amended 2026-11-19: keys encrypted at rest, whole-SCU rounding as a
preference, the measure per feed.*

## Shape

```
owner's client ──(exposure, TS engine)──► uex_feeds.wanted_stock
       │                                          ▲
       └──── POST /functions/v1/uex {push,id} ────┤  relay (service role):
                     │ reads feed + secret key     │  writes pushed_stock / error
                     ▼
   UEX  POST marketplace_listings_stock  {id, in_stock, is_production?}
        Authorization: Bearer <app token>   secret-key: <player key>
```

The client computes (Tier 1, as `LensShareSync` does), writes what
it wants, and pokes the relay. The relay is the only holder of the
app token and the only reader of player keys. The row is the
hand-off: when the harbor watch (037) boots it reads the same rows
on NOTIFY and the relay is deleted; nothing in the client changes
but the poke.

## supabase

**Migration `00086_uex_feeds.sql`**

- `uex_accounts (user_id pk → users, secret_key_enc text,
  uex_user_id int, uex_username text, status text, checked_at,
  pushes_day date, pushes_today int, created_at, updated_at)`. RLS
  own rows. Grants to authenticated: **SELECT column-scoped**
  (everything but `secret_key_enc`) and DELETE (forget). No INSERT
  or UPDATE from clients: the relay writes the row with the service
  role after the UEX check, so the key is read by one party only.
  `secret_key_enc` is AES-256-GCM, `v1.<iv>.<ciphertext>` base64url,
  under the relay's `UEX_KEY_SECRET` (32 random bytes, base64; the
  same value on the harbor watch later). The 40-char check runs on
  the plaintext in the relay.
- `uex_feeds (id identity pk, user_id default auth.uid(), lens_id →
  lenses cascade, subject_uuid uuid, quality int null, unit text
  ('scu'|'count'), listing_id int, listing_slug text, listing_title
  text, listing_unit text, listing_quality int null, listing_expires
  timestamptz null, measure text check in ('scu','boxes','pieces'),
  wanted_stock int null, wanted_at timestamptz,
  pushed_stock int null, pushed_at timestamptz, error text null,
  created_at)`; `unique (user_id, listing_id)`; one feed per line:
  unique index on `(lens_id, subject_uuid, coalesce(quality, -1),
  unit)`. RLS own rows. Grants: SELECT, INSERT, DELETE, UPDATE
  column-scoped to `measure, wanted_stock, wanted_at, listing_title,
  listing_unit, listing_quality, listing_expires` (the client
  refreshes what the public lookup shows; `pushed_*` and `error`
  belong to the relay). Cap: 50 feeds per user, BEFORE INSERT
  trigger (038 idiom). Both tables join the rls-audit lists
  (AUTH_WRITE, column-scoped SELECT and UPDATE whitelists).

**Edge function `supabase/functions/uex/index.ts`** (verify_jwt ON:
the caller is a signed-in player, the user id comes from
`auth.getUser()` on the forwarded JWT). Env: `UEX_API_TOKEN`,
`UEX_KEY_SECRET` (the at-rest key, generated once per project),
`UEX_PRODUCTION` (`1` on prod only; absent → the UEX call omits
`is_production` and the answer says `dry_run: true`). JSON body
`{action, …}`:

- `check {secret_key}`: length 40 or 400; `GET /2.0/user/` with the
  key; on `ok` upsert `uex_accounts` (encrypted key, uex_user_id,
  username, status ok, checked_at) and answer the handle; on a UEX
  error status store nothing and answer the status.
- `push {feed_id}`: the feed must be the caller's and the account
  status ok; `wanted_stock` null → 400; `wanted == pushed` and no
  error → idempotent no-op answering the row; per-player cap 500
  pushes a day via `pushes_day/pushes_today`; then
  `POST /2.0/marketplace_listings_stock/`. On `ok`: `pushed_stock =
  wanted, pushed_at = now, error = null`. On a UEX status
  (`listing_not_found`, `user_not_verified`, …): `error = status,
  pushed_at = now`; the dialog shows it, the next change re-pokes.
  `service_unavailable` and network failures answer 503 without
  touching the row.
- Answers carry `{ok, dry_run, status, feed}` so the client needs no
  second read. `console.error` on 5xx paths (function logs live in
  the dashboard; no Sentry in Deno).

Deploy and secrets go through the Management API with
`SUPABASE_ACCESS_TOKEN` (both projects), as the scmdb-sink runbook
allows; nothing is printed. Dev gets `UEX_API_TOKEN` only, prod
gets `UEX_PRODUCTION=1` too.

## web

- **`lib/uex.ts`** (pure, tested): `parseListingRef(text)` takes a
  bare id, `…?id=N`, or a listing URL ending in the slug;
  `defaultMeasure(listingUnit, lineUnit)`: scu → `scu`, box/crate →
  `boxes`, count line → `pieces`, else `scu`; `feedStock(line, boxes,
  measure, rounding)`: `scu` → whole SCU by the preference (`cut` =
  floor, `round` = nearest), `boxes` → box count (null when the line
  has no box data → a "no box data, scan the shelf" state, nothing
  pushed), `pieces` → the count (floor); `feedMismatch(line,
  listing)` → human lines for the confirm when item or quality
  disagree. Preference `uexStockRounding: 'cut' | 'round'` joins
  `lib/preferences.ts` (default `cut`) and the settings record.
- **`lib/api/uex.ts`**: `useUexAccount()` (own row, no key),
  `useCheckUexKey()` and `useForgetUexKey()` (relay / row delete),
  `useUexFeeds()` (all of the user's feeds; one read serves the
  dialog and the reconciler), `useAddFeed()`, `useRemoveFeed()`,
  `useSetWanted()` (column update), `pushFeed(id)` (relay).
  `lookupListing(ref)` and `ownListings(handle)` are browser-direct
  public GETs on `marketplace_listings` (no token, CORS open); the
  prod CSP `connect-src` gains `https://api.uexcorp.uk`.
- **`app/UexFeedSync.tsx`**, the `LensShareSync` pattern: outer gate
  (session, account ok, at least one feed); inner computes exposure
  for the lenses that have feeds, `wanted` per feed, writes rows
  whose `wanted` differs (debounced 1.5 s, no timer retry), then
  pokes the relay for each written row. The exposure inputs (free
  stock, maps) are lifted out of `LensShareSync` into a shared
  `useExposureInputs()` so the two reconcilers agree by construction.
- **Settings**: the Integrations card gains a "UEX marketplace" row
  (handle or "not connected") → `/settings/integrations/uex`
  (`IntegrationUexPage`): what it does, where the key lives on UEX, a
  password field with "Check and save", the result (handle, RSI
  verification), "Forget key" with confirm, the whole-SCU choice
  (cut off / round), a dry-run note off prod.
- **Lenses page**: "UEX listings…" beside "Sell post…" opens
  `UexFeedsDialog`: one row per exposed line (name, quality, release
  with unit) and its feed (listing title, unit, wanted → pushed, time
  or error, expiry) or the tie field (paste, or pick from the
  handle's live listings), the mismatch confirm, "stop feeding". No
  key → one line pointing at Settings.
- **changelog** 0.16.0 "Stock on UEX" and `docs/changelog-0.16.0.md`.

## Tests

`tests/lib/uex.test.ts` (parse, feedStock per unit, mismatch);
`tests/app/UexFeedSync.test.tsx` (writes wanted only on change, pokes
once, no retry on error); `tests/pages/IntegrationUexPage.test.tsx`
(check flow, forget confirm); `tests/pages/UexFeedsDialog.test.tsx`
(tie by paste, mismatch confirm, stop); the rls-audit update in
tools/data-sync. The relay gets a hand smoke on dev (dry run) with
the owner's key, then prod with `is_production` on one listing.

## Order

migration (dev + prod) → relay on dev → pure lib + tests → api hooks
→ settings page → dialog → reconciler → relay on prod → hand test →
changelog.

## v2 additions (2026-11-19)

- Preferences: `uexLensId: number | null` (the UEX lens),
  `uexLocationOnly: boolean` (default true). Both in `preferences.ts`
  and the settings record; the UEX settings page gets the lens
  select and the switch.
- Migration `00087_uex_feeds_auto.sql`: `uex_feeds.auto boolean not
  null default false` (the matcher's rows, pruned by it),
  `listing_location text`, `location_note text` (what the matcher
  resolved the location to, or why it fell back). Column-scoped
  UPDATE grant grows by the two text columns; INSERT covers `auto`.
- `lib/uex.ts`: `locationTerms(uexLocation)` → the " - " segments,
  lower-cased; `matchListings(listings, lines, feeds)` → the feeds to
  add (listing × line, measure preset) and the feeds to prune;
  `exposedByPlace(trace, holdingPlace)` → per line, the release split
  by the holding's place chain (sum of a row's `exposed` steps minus
  its `hidden` and `trimmed` ones; boxes from `boxes.exposed`).
- `lib/api/uex.ts`: `useOwnListings(username)` (public GET,
  `cache: 'no-store'`, 5-min stale, refetch on focus) — one read
  serves the dialog and the reconciler.
- `UexFeedSync`: with a UEX lens, one child for that lens only: runs
  the matcher (adds `auto` feeds, prunes gone ones), then the wanted
  computation with the place filter (`useLocations` gives name and
  parent_name; the chain is walked by name).
- Dialog: auto badge, location line per feed, unmatched listings.
