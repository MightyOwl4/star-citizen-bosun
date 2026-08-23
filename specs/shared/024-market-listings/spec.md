# 024 — Market listings: reliable player-market pricing

**Status**: approved 2026-08-23 · **Scope**: shared (data-sync + web) ·
**Release**: 0.5.0 — "UEX polishing" gets its own minor-version hat
(user, 2026-08-23). Study: `docs/uex-marketplace-history.md`.

## Why

Bosun prices player-market goods from UEX's bracket averages
(`marketplace_prices_averages_all`, feature 008). Those numbers smear
qualities into eight brackets, are asks not deals, and are owned by
noise at the thin top tiers: storefront placeholders that never sell,
"sold out" listings UEX keeps on the page, per-lot prices on fractional
boxes, crafted gear cross-tagged to its material. UEX also forgets its
own history after ~30 days, so patch boundaries — the moment the
weighting model needs most — vanish unless we keep them.

The result today: the Trade market view dims most cells as "thin
evidence" and the user cannot tell a thin-but-honest price from a
polluted one.

## What

### Data (synced daily, kept forever)

A daily job after UEX's 00:09 UTC snapshot pulls, per catalog material
with a UEX item id (~200 items):

- `marketplace_prices_history` → **listing snapshots** (one row per
  listing per day, exact quality, patch version). Append-only.
- `marketplace_listings` → **listings** (seller handle, title,
  description, unit, sold-out flag, expiry) + a daily **observation**
  trail (price, announced quantity, sold-out) per listing.

Retention: **everything, indefinitely** (user). A bounded policy is
designed only if growth becomes a problem.

Seller handles are public UEX usernames but stay **server-side only**:
the client receives counts and reasons, never names.

### Listing rules (each listing gets a class and a reason)

- **Sold out**: from the day `is_sold_out` flips, the listing
  contributes to **no** average. Earlier observations stay and count
  for their own days. A flip well before expiry is the closest public
  proxy for a closed deal.
- **Storefront sellers**: flagged as *accounts* from a per-seller
  profile (distinct items, live listings, lot-pricing share, sold-out
  share, patch-spanning flat listings) — heuristic thresholds **plus a
  curated allow/deny list** in the sync config. All listings of a
  flagged seller are excluded and counted as "storefront ignored".
- **Lot-priced rows** (`unit`/`set`/`pack`/`crate`): announced SCU is
  extracted from title/description by regex; price per SCU is derived
  and kept only inside a sanity band around the SCU-priced reference
  for that item/quality; otherwise the row is **unpriceable** — never
  guessed. "per scu" in the text means the price already is per SCU.
- **Cross-tagged equipment**: `id_category ≠ Commodities` drops the
  row; a stopword title heuristic (strip numbers/units, the material
  name, marketplace jargon; flag > 2 residual words or equipment
  vocabulary) catches the rest.
- **Reliability tiers**: *reliable* (×2–3 — announced quantity
  **changes** in either direction between pulls, a listing gone or
  sold-out within ≤ 7 days of first sight, a genuine price cut;
  demoted if outside the sanity band), *unclassified* (×1 — the
  default, a day-one listing is never judged), *unreliable* (0 —
  excluded, counted).

### The number

Per (material, exact quality, buy/sell): a weighted median of the
kept observations with the patch-aware blend from the study — last
week of this patch leads, this-patch month damps, at a boundary the
*previous* patch's **first** week stands in, never its last. Patch
identity comes from `game_version` per row reconciled with
`pu_versions`. Each estimate carries counts (reliable / unclassified /
excluded by reason), spread, and an **unreliable** flag with a reason
("2 listings", "3 storefront ignored", "previous patch only").

**Long-term benchmark (024b, 2026-08-23).** Exotic qualities are thin
in any single month by design, so every cell also carries a benchmark
built from Bosun's own persisted daily medians across *every* patch
(each finished patch's last week dropped — the end-of-patch dump;
older patches weigh less). A window with fewer than three listings
leans on it, and the evidence behind the flag becomes the cell's
lifetime listings, which grow with history. Two or more live listings
far off the benchmark win outright — demand moved (Titanium for
Wikelo). Exact-quality grain is never pooled: an off quality is often a
typo, and the glyph is the honest answer.

The existing bracket averages stay as the fallback where no estimate
exists yet; `resolvePrice()` keeps its contract so Market, the
tier-table signal and the wishlist craft-vs-buy switch sources without
UI surgery.

### Trade market view — new design language

- **Two views behind a "per SCU" switch** (default off, user
  2026-08-23): off = stock assessment — bucket totals where stock
  exists, blank where you hold nothing (zero is valid math); on = the
  market price per SCU in every tier cell, held or not — the "what
  does q907 go for?" view. In per-SCU mode a second switch adds unheld
  materials that have a price.
- **Colour says profitability vs the kiosk (TDD), reliable or not**:
  green when the UEX side clears the user's premium/gain thresholds,
  neutral otherwise. No dimming.
- **Reliability is a small warning glyph** with the reason in its
  tooltip and in the cell card — so a profitable-but-thin spot is
  *green with a glyph*.
- The cell card shows "n listings · m storefront · k sold-out ignored"
  and the reason text.

### Out of scope

AI parsing of listing text (open question f), equipment items, price
history charts (008 F4), the where-to-sell advisor (008 F3), a UEX
seller census beyond what the material sweep sees.

## Assumptions

- "All positions" = every tier cell of a material row; unheld
  materials are behind a switch (default off) to keep the table the
  size of the user's stock.
- Storefront thresholds and the sanity band are constants in the
  sync, tuned later on more than Iron; the curated list covers the
  gap.
