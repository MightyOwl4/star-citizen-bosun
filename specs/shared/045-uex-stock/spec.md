# 045 — A UEX listing fed by a lens

*Origin: the UEX storefront study (`docs/uex-storefront-feasibility.md`,
2026-11-17) found no way to update a listing's stock through the API
and parked the "keepalive" idea. The user asked on the UEX Discord on
2026-11-17; on 2026-11-19 UEX answered with a new endpoint,
`marketplace_listings_stock` ("Your idea is now implemented"): one call
sets a listing's whole stock, 0 marks it sold out, retries are safe,
`is_production` left out means a dry run, and it works on the caller's
own listings and on those of an organization they trade for. UEX asked
for feedback once Bosun uses it.*

## What

A UEX marketplace listing can be **fed** by a line of one of the
owner's lenses: the material and quality the listing sells. From then
on Bosun keeps the listing's **in-stock number** equal to what the lens
**releases** for that line — the same number the lens's share page
shows — without the owner touching the UEX "My Listings" counter. When
the lens releases nothing, the listing goes **sold out**; when stock
comes back, it comes back. Nothing else about the listing (title,
price, description) is ever touched: UEX reviews those, and the 044
share link in the description already keeps the box detail true.

Feeding is a per-listing tie, made and undone by the owner on the
Lenses page. A lens can feed several listings (one per line); a
listing is fed by at most one line.

## Why

The one hand step left in the "lens → UEX ad" flow was the stock
counter: a sale in game, a transit, a re-scan changed the lens's
release while the ad kept saying "7 SCU". Stale stock is the thing the
UEX terms dislike most and the thing a buyer trusts most. The number
already exists in Bosun (the lens release); the API now takes it.

## How it feels

- **Settings → Integrations → UEX.** The owner pastes their UEX
  **secret key** (40 characters, from their UEX profile). Bosun checks
  it at once and shows whose key it is (the UEX handle) or why it was
  refused. The key can be cleared any time; clearing stops every feed
  and leaves the ties in place, paused.
- **Lenses page, per lens: "UEX listings…"** next to "Sell post…". A
  dialog lists the lens's exposed lines (material, quality, released
  quantity, unit) and, per line, the listing it feeds: title, unit,
  the stock UEX shows, when it expires, and the last push (time, or
  the error). An unfed line has a "feed a listing" field: the owner
  pastes the listing's URL or id (or picks from their own live
  listings, found by their UEX handle); Bosun shows the listing's
  title, item and quality and asks for a confirm when the listing's
  quality or item does not match the line. "Stop feeding" undoes it.
- **The push is automatic and quiet.** Like the live share links, the
  owner's open Bosun computes the release after every holdings change
  and pushes only when the number differs from the last one pushed
  (debounced so transient states settle). Nothing is pushed on a
  timer, nothing is retried on a timer: the next real change re-arms
  it. Only the signed-in owner's client pushes — never the daemon
  (037 Tier 1: private holdings never leave the client).
- **The unit.** `in_stock` is an integer in the listing's own unit:
  a listing sold **by SCU** gets the release rounded **down** to whole
  SCU; a listing sold **by box** gets the number of boxes the lens
  releases (043/044 data, partial boxes count as boxes); a listing in
  **pieces** (gems, components) gets the count. The unit comes from
  the listing as UEX records it; the dialog names it so a mismatch
  (a "unit" listing fed by an SCU line) is visible.
- **Sold out and back.** A release of 0 pushes 0; UEX marks the ad
  sold out. Any later positive push clears it.
- **When the listing is gone** (expired, removed, no longer the
  owner's): the push fails with "listing not found", the tie is shown
  as **broken** with the reason, and stays until the owner stops it or
  re-ties the line to a new listing. Bosun never recreates listings.
- **When the key is refused** (invalid, user suspended, unverified):
  every feed pauses, Settings and the lens dialog say why, and nothing
  is pushed until a working key is pasted.
- **Dry run on dev.** A Bosun build that is not production never
  touches production listings: it calls without `is_production`, UEX
  validates and writes nothing. The dialog on dev says "dry run".

## Decisions (user, 2026-11-19)

- **Create-only stays out.** 045 feeds existing listings. Posting a
  new listing from Bosun (the study's option 1) remains a separate,
  later spec; the "Sell post…" copy stays the way to write the ad.
- **One line, one listing, exact quality.** A listing's quality is a
  single number on UEX and the lens releases per exact quality; the
  tie matches them one to one. A listing meant to cover several
  qualities ("Q900+") is not a v1 case — the owner is warned at tie
  time and the stock pushed is the one quality's release.
- **The secret key is stored with the account** (user, 2026-11-19:
  "a settings field for the key, per user"). Pasted once in Settings,
  checked against UEX on paste, kept server-side so every device
  feeds and the harbor watch (037) can take the push over later. The
  browser never reads it back after the paste; the relay does.
- **Bosun's app token stays as it is**: one registration, one token,
  held server-side. From UEX's side Bosun is one community app
  serving many players; every player acts under their own key.
- **Whole SCU is a setting** (user, 2026-11-19): Bosun holds
  fractions, UEX shows integers. The UEX settings page has one
  choice for all feeds: **cut off** (7.4 → 7, the default: never
  promise what the box cannot hold) or **round** (7.6 → 8).
- **The measure is per feed.** UEX counts in SCU or pieces, but a
  seller may list boxes as "units" ("2 units of Iron 970" meaning two
  boxes). Each feed carries what its number counts: **SCU**, **boxes**
  (042/044 data; a partial box is a box) or **pieces**; the tie
  dialog presets it from the listing's unit (scu → SCU, box/crate →
  boxes, a count line → pieces, anything else → SCU) and the owner
  can change it on the row.
- **Encrypted at rest.** The key is stored encrypted with a secret
  only the relay holds (and the harbor watch later); a database dump
  or the console shows ciphertext.
- **Items later, for free.** Lenses expose materials today; when
  stash items join (a planned lens extension), their lines are count
  lines and feed a listing in pieces with no new work: a feed is
  keyed by subject, quality and unit, not by material.
- **The UEX handle** learned from the key check is kept beside the
  key and used to list the player's own live listings for picking.
- **A line the lens stops exposing** pushes 0 and keeps the tie:
  stock may return.
- **Org listings:** out of scope for v1 (UEX allows them for an org's
  traders; Bosun's org lenses are pooled contributions written by
  many clients — a different writer story, 037's).
- **Quota:** Bosun's app token has used a sliver of its daily quota
  since July (33 K requests in four months, the daily bar near zero).
  Push-on-change keeps 045 in the noise; the per-player cap in the
  relay is a safety against a runaway client, not a budget.
- **Feedback to UEX** once live: the user posts, Claude drafts.

## Trust

- UEX needs two credentials on the call: Bosun's **app token**
  (registered by the owner of Bosun, with a shared quota of 120
  calls a minute) and the user's **secret key**. The app token cannot
  live in the browser bundle, so the call goes through a tiny Bosun
  relay (the same kind of piece as the SCMDB sink) that adds the app
  token and forwards; the relay keeps nothing. The user's key rides
  each request and is used only against UEX.
- Bosun pushes a number, never reads the user's negotiations, email
  or Discord through the key, and never deletes a listing.
- Every push and its result are visible in the lens dialog; no push
  happens for a lens the owner has not tied.

## Clarifying questions

Asked and answered 2026-11-19; folded into Decisions above.

## Not in scope

Creating or deleting listings; price or description sync; org
listings; the desktop app; any UEX read beyond the public listing
lookup and the key check.

## v2 — the UEX lens (user, 2026-11-19, after the first dry run)

Hand ties cost more than they save. Instead:

- **One lens is the UEX lens**, chosen in Settings → Integrations →
  UEX (any lens: a generic trade lens or one tailored for UEX). No
  UEX lens, no feeds.
- **Listings match themselves.** Bosun reads the player's live
  listings by handle (public read, no token) and ties every sell
  listing whose item and quality match a line the UEX lens releases
  (item by the catalog's UEX item id, with the listing title as the
  fallback; quality exact). A listing that stops matching or
  disappears from the live list loses its tie by itself; a hand tie
  (still possible, for the odd listing) stays until stopped.
- **Location matters** (default on: "only stock at the listing's
  location"). 800 Stileron split between Lorville and Ruin Station
  must not advertise 800 at Lorville. A UEX listing's location is
  free text with sub-places ("Kel-To - Teasa Spaceport - Lorville");
  the stock behind a listing is the lens's release from holdings
  whose place, or any parent of it, is named in that text. A
  listing whose location names no place Bosun knows is fed the
  whole release and says so in the dialog. Off: every listing gets
  the whole release, as v1 did.
- The dialog on the Lenses page becomes the ledger: matched feeds
  (badged auto), the location each one counts, unmatched listings
  ("no line for …") and unmatched lines, plus the hand tie.

## v3 — validation tools on the grid (outline, user 2026-11-19)

Two buttons at the end of the Trade market filter bar (and the
Materials filter bar, same code), shown only while the active lens
chip is the UEX lens:

1. **Show listings.** Reads the player's live listings once and marks
   every grid cell a listing answers for with a small UEX mark in the
   cell's top-right corner, over the content, out of the flow. The
   check is remembered for the session (a reload forgets it) and
   the marks stay while the lens is active. The button's caption
   reports the check: "5 listings · 4 tied · 1 without a line".
2. **Update stock.** Pushes every tied listing's current number to
   UEX now, whether or not the automatic push already did. After a
   successful round the button remembers what it pushed and stays
   disabled until the inventory behind any tied line changes —
   regardless of whether the automatic push ran in between. The
   caption says "pushed 4 · 20:41" or names the listing UEX refused.

### Open points (to settle before plan)

- **What a mark means.** Proposed: a cell gets the mark when a
  **tie** (auto or hand) exists for a line in that cell; the mark
  tints red when that tie's last push was refused. A listing with no
  line is counted on the button, not marked (no cell to mark). Or:
  mark any cell whose material + quality a listing names, tied or
  not, in two shades.
- **Trade only first, or Materials too?** Proposed: Trade first (the
  selling context); Materials gets the same aside later at no cost.
- **Session memory** = this tab until reload (TanStack cache with no
  expiry), not the account. Confirm.
- **A cell holding two tied qualities** wears one mark whose title
  lists both listings.
- **Force push counts** against the per-player daily cap (500).

## v4 — the floor (user, 2026-11-20, after the first real sync)

The first production sync did its job too well: a listing that
carries a "minimum trade 1M" disclaimer got 1 SCU of Stileron 500
advertised the moment the stock behind it fell to one box — an offer
the owner would never honour. A listing needs a floor.

- **Minimum listing value** (Settings → Integrations → UEX
  marketplace, aUEC, default 0 = off). A fed listing whose number
  times its UEX price falls under the floor is pushed as **sold out**
  (0), and comes back by itself once the stock clears the floor. The
  price is the listing's own, as UEX shows it (per the listing's
  unit); Bosun never sets prices.
- **Per-listing minimum stock** on the UEX listings dialog — "Stileron
  517 — minimum 15 SCU" — in the feed's measure. When set it replaces
  the value floor for that listing (the owner spoke about this ad
  specifically); clear it to fall back.
- A held listing says so wherever the number shows: the dialog row
  ("held — under the 1,000,000 aUEC minimum" / "under the 15 SCU
  minimum"), the Trade corner mark's title. The honest number is kept
  beside it so the owner sees what the stock would advertise.
- The **UEX listings… dialog opens from Trade too** (tab bar, beside
  Show listings) while the UEX lens is the active chip — the selling
  context is where the floor gets tuned.
- The listing's price, title and location are **refreshed** on the
  UEX lens from the live listings (the matcher already reads them);
  hand ties take the price at tie time.
