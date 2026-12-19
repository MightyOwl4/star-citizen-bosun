# UEX marketplace price history — study & pre-plan

Status: **implemented as spec 024 / release 0.5.0** (2026-08-23; see
`specs/shared/024-market-listings/`). Study history: 2026-08-09, re-probed
2026-08-22, scope expanded 2026-08-23: seller flagging, sold-out,
lot-priced and cross-tagged listings, reliability tiers, Trade-view
redesign). Owner of the open question: UEX Discord (asked 2026-08-09,
no answer recorded).

## 1. Problem

Bosun's player-market prices come from `marketplace_prices_averages_all`
(synced every 12 h into `market_price_averages`, see spec 008). That feed
is **skewed** in two independent ways:

- **Brackets smear qualities.** UEX aggregates per `quality_tier` 0–7
  (1 = q1–499, …, 7 = q950–1000). Tier 7 merges the distinct in-game
  q1000 with q950–999; tier 6 merges q900–949. High-tier pricing, where
  the money is, is the least precise.
- **Asks, not deals — and polluted asks.** Averages are built from
  *active listings*. Storefront placeholders (e.g. a 10.75 M "Iron t7"
  headline listing that never sells) sit in the average for weeks. With
  `listings_count` of 2–3 at the top tiers, one placeholder owns the
  number.

And the listings themselves are noisy in ways no average can undo
(2026-08-23): storefront accounts, "sold out" listings UEX keeps on the
page, per-lot prices on fractional boxes, and crafted equipment
cross-tagged to the material it was made from.

The Trade market view, the tier-table "UEX worth-the-trip" signal, and
the wishlist's craft-vs-buy projections all read these averages.

## 2. The candidate feed: `GET /2.0/marketplace_prices_history?id_item=N`

Per-item. Verified twice (2026-08-09 on Iron `id_item=5918` against the
UEX UI page `marketplace/averages/?id_item=5918&quality_tier=6&…`, which
is exactly this endpoint with client-side filters: 68 rows, min/avg/max
3.8 M / 5.3 M / 7.5 M matched the page; re-probed 2026-08-22).

### Row shape (2026-08-22)

```
id, id_item, id_listing, id_terminal, id_star_system, id_category,
item_id_category, item_uuid (null for commodities), item_slug, item_name,
operation (sell|buy), price (STRING), unit (scu|cscu|unit|set|…),
currency, quality (EXACT value), quality_tier, game_version,
date_added (epoch s), date_removed (epoch s, 0 = still active),
terminal_name/nickname/slug (null for player market),
star_system_name/code
```

No seller, no stock, no title. `id_listing` is the only bridge to the
listing itself (§2b).

### What it is — and is not

- **Daily snapshots of active listings.** 715 of 835 Iron rows carry
  `date_added` at 00:xx UTC; one row per listing per day it was seen
  (one listing: 32 snapshots). 83 distinct listings over 31 days.
- **Not a conversions (closed-deal) feed.** User-validated on
  2026-08-09: one listing recurs daily; a seller with 18 SCU can
  convert 18 × 1 SCU against one listing. UEX's UI has "Negotiations &
  Conversions" but **no public endpoint exposes it** (asked on UEX
  Discord 2026-08-09). The sold-out flip (§3b) is the closest public
  proxy.
- **Already excludes sold-out listings.** Of the 36 listings snapshotted
  on 2026-08-21/22, none is `is_sold_out=1` on the listings feed — UEX
  drops them at snapshot time. (15 of the 36 have `in_stock=0`, which
  means nothing, see §3b.)
- **Rolling ~30-day window.** On 2026-08-09 the feed still held 4.8.3
  rows; on 2026-08-22 it spans 2026-07-23 → 08-22, 4.9 only. UEX
  forgets history — including the patch boundary, which is precisely the
  period the weighting model (§4) needs. **We must snapshot daily
  ourselves to keep anything older than a month.**
- `date_start=YYYY-MM-DD` is honoured (835 → 248 rows); `game_version=`
  and `date_added_start=` are ignored.
- Cloudflare 403s Python's default User-Agent; `curl`/custom UA with the
  bearer token works. Throughput cost: one call per item — ~200 catalog
  materials ≈ 200 calls/day against a 172 800/day, 120/min quota.
  Equipment items (thousands) are out of scope for v1.

### What it gives that the averages never will

| Signal | Averages feed | History feed |
|---|---|---|
| Quality | bracket 0–7 | exact value (q905 vs q907 vs q970 vs q1000) |
| Patch | none | `game_version` per row |
| Listing identity | none | `id_listing` → dedup, lifetime, price-change tracking |
| Unit | one | per row (scu / cscu / unit / set…) |
| Region | none | star system |
| Time | 7d/30d rolling | daily snapshots (after we persist them) |

## 2b. The companion feed: `GET /2.0/marketplace_listings?id_item=N`

Probed 2026-08-23 on Iron. This is where the seller, the stock state
and the free text live; the history feed carries none of them.

### Row shape

```
id (= history.id_listing), id_category (36 = Commodities), id_item,
id_star_system, id_terminal, id_organization (0 on all 100 rows —
unusable), operation, type ("item"), slug, title, description,
unit (unit|scu|set|crate|pack…), price (STRING), price_old, currency,
location (free text), source (looted|crafted|null|""), language,
is_sold_out (0|1), availability (ready_pickup|immediate|negotiable|
scheduled|null|""), durability, quality (exact, nullable), in_stock
(int, meaningless), votes, hours_expiration, date_added, date_approved,
date_expiration, user_name, user_username, user_avatar, total_views,
total_negotiations (0 on all 100), photos
```

### Behaviour

- `id_item=N` → the **latest ≤100 listings** for the item, sold-out
  included (Iron: 100 rows, 36 sold out, oldest 2026-06-07). `page=`
  is ignored (pages 1–3 identical). Daily pulls therefore see every
  listing of a normal material; a material with >100 new listings
  per ~2.5 months would lose the tail — not the case for any ore yet.
- `username=<handle>` works and is cross-item (one storefront account → 56 listings
  over 21 items). The natural way to build a seller census.
- No filter → latest 500 site-wide; `id_category=`, `is_sold_out=`
  ignored.
- Iron shape: `unit` 56 / `scu` 38 / `set` 2 / `pack` 2 / `crate` 1;
  76 distinct sellers (top: one account with 7, five sellers at 3); one row with
  `id_category=1` — not a commodity at all.

### Join

`market_listing_snapshots.id_listing = market_listings.id_listing`.
Snapshots stay the price trail; listings supply seller, text, sold-out
and expiry. Both are pulled daily, one call per item each.

## 3. Listing heuristics (data-backed, Iron 2026-07-23→08-23)

### 3a. Placeholders (from 2026-08-09)

- **Flat-price long-lived listings**: 12 of 83 listings were seen ≥ 20
  days at an unchanged price (e.g. 147841: 30 days @ 8.0 M q907;
  155256: 25 days @ 2.0 M q874). These are storefront placeholders or
  dead stock; their weight should decay with age-at-flat-price.
- **Patch-spanning flat listings** (user's rule): a listing observed
  daily at an unchanged price that survives a `game_version` boundary is
  almost definitionally a placeholder — it advertises stock that was
  wiped. Needs our own persisted history to detect (UEX's window hides
  boundaries after ~30 days).
- **Price cuts are the honest signal**: 29 listings changed price;
  movements like 30 M → 20 M or 20 M → 10 M mark real sellers chasing
  the market. Weight the *latest* price of a changed listing highest.
- **Literal q0/q1 rows** are garbage in the player market (Iron: 6 rows
  at q0) — drop.
- Prefer **median** over mean within a (item, quality, day) cell; the
  mean is what the placeholders skew.

### 3b. Sold-out listings

UEX keeps sold-out listings on the marketplace page; they have no
stock and must not price anything.

- Rule (user, final): **from the day `is_sold_out` flips, the listing
  contributes to no average.** Its observations from before the flip
  stay in history and keep counting for the days they were observed
  on — they were real asks then.
- Record the flip date as `sold_out_on`. UEX's history feed already
  excludes sold-out listings at snapshot time, so the rule mainly
  guards the listings-derived layer and the UI.
- **The flip is a conversion proxy.** A non-storefront listing that
  flips sold-out well before `date_expiration` most likely sold near
  its last price — the best public evidence of a deal we will get
  (see §4). Caveat: storefronts bulk-flag too (one account: 56/56 sold out).
- `in_stock` is **not** a stock signal: 63 of 100 live Iron listings
  leave it at 0; the quantity lives in the title/description.

### 3c. Storefront sellers

Accounts that operate storefronts at large — many items, many
listings, placeholder prices, bulk sold-out flips — are flagged as
accounts, not per listing.

- **Per-seller profile** (daily, over `market_listings`): distinct
  items, live listings, share of `unit`/`set`/`pack` pricing, median
  listing age, share flat-price, share flipped sold-out on a single
  day, any listing surviving a patch boundary.
- **Auto flag** when thresholds clear (to tune on a census: ≥ N distinct
  items AND ≥ M live listings, or any patch-spanning flat listing) —
  **plus a curated override list** (allow/deny by `user_username`) in
  the sync config, because the heuristics will be wrong both ways.
- Treatment: **all listings of a flagged seller are excluded** from the
  statistics and reported as "n storefront listings ignored". Per-listing
  placeholder heuristics (3a) stay as the second net for unflagged
  sellers.
- Privacy posture: store the public UEX handle only (no avatar, no
  profile URL), server-side; the client receives counts, never names.
- `id_organization` is 0 on every row seen — organisations cannot be
  flagged via the API; handle-level only.

### 3d. Lot-priced rows (`unit` / `set` / `pack` / `crate`)

56 % of Iron listings are `unit`-priced and the number is ambiguous:
sometimes per SCU ("30m per scu"), usually the whole lot ("0.655 SCU
970Q Iron 7 million"). UEX only has an integer quantity field on the
site, so a 0.023 SCU box and a 1.371 SCU box (Taranite, 2026-08-23)
both end up as "1 unit" with the fractional SCU in free text.

- **Regex extraction**, not AI (for now): `(\d+[.,]\d+|\d+)\s*scus?`
  over title + description yields `qty_scu`; explicit "per scu" /
  "/scu" / "m per scu" marks the price as per-SCU directly. Hits on
  most Iron rows ("0.4 SCU of the finest", "4 SCU 907Q Iron for 12m",
  "Iron 907 1.2scus" — the shapes, not the listings' own words).
- `price_per_scu = price / qty_scu` for lot rows; kept only if it lands
  within a **sanity band** around the `scu`-priced median for that
  (item, quality). Outside the band, or no quantity found → the row is
  **unpriceable** and dropped — never guessed.
- Multi-quality lots ("970 x 2 SCU - 26M, 907 x 1 SCU - 4.5M")
  are unpriceable in v1.
- AI parsing stays an open question: a model call per *new* listing
  (a few hundred/day) would resolve most of the unpriceable tail.

### 3e. Cross-tagged crafted equipment

Listings for crafted gear tagged to the material they were made from
(a "Heavy Armor Set 853 Taranite" under Taranite).

- **Structural signal first**: `id_category != 36` (Commodities). The
  Geist set is in *Sets*; 1 of 100 Iron rows is `id_category=1`. Drop.
- **Title heuristic** for the ones filed as category 36 ("CQ7 crafted
  907 iron 896 others"): strip numbers and units (q, scu, m/mil/k, %),
  strip the material name, strip a marketplace stopword list (wts/wtb/
  wtt, quality, stock, available, total, per, box/crate/lot, payment,
  negotiable, …), then flag if > 2 residual words **or** the residue
  contains equipment vocabulary (armor, set, helmet, weapon, crafted,
  …). Without the stopword pass the > 2-word rule flags 15/100 Iron
  titles, mostly legitimate chatty sellers ("WTS iron 970Q | 2 SCU in
  Stock") — the stopword list is required, not optional.
- Listing-level exclusion (`reason = cross_tagged`); it says nothing
  about the seller.

### 3f. Reliability tiers

Exclusion is not binary. Every listing carries a class that sets its
weight in the blend (§4):

| Class | Weight | Evidence |
|---|---|---|
| **reliable** | ×2–3 | announced `qty_scu` *changes* between daily pulls — either direction (an active miner restocks as well as sells; with one pull a day "sell 1, add 2" is only ever seen as +1, so a net increase is tended stock, not a stale ask — `reason = qty_turnover`, direction kept in the observation trail); listing disappears or flips sold-out within ≤ 7 days (tunable) of `first_seen`; genuine price cut (3a). Demoted to *unclassified* if `price_per_scu` sits outside the sanity band — fast-moving but absurd is still absurd. |
| **unclassified** | ×1 | no signal yet. New listings start here; a day-one listing is never promoted or punished. |
| **unreliable** | 0 (excluded, counted in the UI line) | sold-out (3b), storefront seller (3c), cross-tagged (3e), unpriceable (3d), flat placeholder ≥ N days, patch-spanning (3a). |

The class is recomputed daily from the observation trail
(`market_listing_observations`, §5), so it needs price and `qty_scu`
kept per day, not just the latest.

Filter order in the stats lib: sold-out → flagged seller → category /
title cross-tag → unit normalisation (scu direct; lots via `qty_scu` +
sanity band) → placeholder heuristics → class weights → median.

## 4. Patch-aware weighting (user's model, 2026-08-09)

Game dynamics: towards the end of a patch trade intensifies — sellers
dump inventory, crafters buy last-minute. Prices generally fall, some
items spike. **End-of-patch prices for 900+ materials say little about
the next patch** (mats are wiped, gems may reroll lower — see memory
`patch-wipe-dynamics`).

Model:

1. **Last week of this patch** — primary signal.
2. **This-patch monthly** — blended in to damp outliers.
3. **At a patch boundary** (no this-patch data yet): approximate from
   the **previous patch's first week**, not its last.
4. All-time — lowest weight / display only.

Each observation's weight = recency weight (above) × class weight
(3f). **Conversion proxy** (2026-08-23): a non-storefront listing that
flipped sold-out before expiry gets the *reliable* bonus on its
pre-flip observations — the nearest thing to a closed deal the public
API offers.

Patch identity = `game_version` on each row, reconciled with our
`pu_versions` table (016 patch-roll) so "first week of a patch" has a
real start date.

## 5. Pre-plan (for the spec; numbering TBD — 021/022 reserved)

Scope: "UEX polishing" — a minor-version cycle of its own (user).

### Sync (tools/data-sync)

Two daily passes after UEX's 00:09 UTC snapshot, one call per catalog
material with a UEX item id (the `commodities` endpoint links `id_item`
↔ name; resolver in `src/uex.ts`); ~400 calls/day against a 172 800/day
quota.

- `marketplace_prices_history?id_item=N&date_start=<yesterday>` →
  append-only **`market_listing_snapshots`** `(uex_history_id PK,
  id_listing, id_item, commodity_uuid, operation, unit, currency,
  quality, price, game_version, star_system_code, seen_on date)`.
- `marketplace_listings?id_item=N` → upsert **`market_listings`**
  `(id_listing PK, id_item, commodity_uuid, id_category, user_username,
  operation, unit, title, description, quality, price, price_old,
  is_sold_out, sold_out_on, availability, date_added, date_expiration,
  first_seen, last_seen, qty_scu NULL, price_per_scu NULL,
  reliability enum(reliable|unclassified|unreliable), reason
  enum(sold_out|storefront|cross_tagged|unpriceable|placeholder|
  qty_turnover|quick_sale|price_cut) NULL)` plus the child trail
  **`market_listing_observations`** `(id_listing, seen_on, price,
  qty_scu, is_sold_out)` that the daily reclassification reads.
- Derived **`market_sellers`** `(user_username PK, first_seen,
  last_seen, items, listings, sold_out_share, unit_priced_share,
  flagged_auto, flagged_manual, note)`; the curated allow/deny list
  lives in the sync config and lands in `flagged_manual`.
- A per-(item, quality, day) rollup **`market_daily_stats`** keeps the
  client off the raw tables.
- **Retention: keep everything**, indefinitely, well past UEX's 30-day
  window (user, final). ~30 rows × 200 items × 365 ≈ 2 M snapshot
  rows/yr is far from the 500 MB floor; a bounded policy is designed
  only if growth becomes a problem.

### Stats (pure lib)

Per (item, quality value, operation, unit): daily median/min/max/count
after the §3 filter chain; then the patch-aware blend (§4) producing
the number the existing `PriceBook` consumes, plus a confidence
summary (reliable count, unclassified count, excluded counts by
reason, spread). Keep `resolvePrice()`'s contract so the Trade market,
tier-table signal, and wishlist craft-vs-buy switch sources without UI
surgery; `ResolvedPrice.lowEvidence` becomes the lib-level "unreliable"
flag with a reason.

### Surface — Trade market view redesign (user, 2026-08-23)

With the noise discarded, the remaining price is shown more
aggressively, not less. Files: `web/src/pages/TradeMarketView.tsx`,
`web/src/components/TierTable/TierTable.tsx`, `web/src/lib/trade.ts`,
`web/src/pages/TradeCellCard.tsx`.

- **Every tier cell shows the market average, held or not.** Today
  `held = rows.filter(r => r.total > 0)` and unheld buckets are null
  cells; instead every material × tier with a known price renders —
  per-SCU average for empty buckets, bucket total where stock exists.
- **Colour = profitability vs TDD (kiosk), reliable or not.** The
  `uexWorth` / `uexMuted` split gated by `confident` in `tradeSignal`
  goes away: `worth` is computed whenever both sides exist and the
  cell colours on it (green = clears the premium/gain thresholds;
  neutral otherwise; a loss tone is an open choice). No dimming.
- **Reliability = a small warning icon** with a tooltip naming the
  reason ("2 listings", "3 storefront listings ignored", "all
  unclassified"), so a profitable-but-thin spot is *green with an
  icon*. `TradeSignal` gains `unreliable: boolean` + `reason`; the cell
  card repeats the reason and the count line "n listings · m storefront
  · k sold-out ignored".
- This redesign **can ship ahead of the pipeline** on the existing
  averages feed (flag = `listings_count < CONFIDENT_LISTINGS_MIN`); the
  spec splits it into its own task group.
- A Trade-view toggle "include storefronts" is a maybe.

### Keep

`marketplace_prices_averages_all` stays the fallback for items with no
history yet.

### Open questions

- (a) UEX Discord — conversions feed? q1000 vs q950–999 in averages?
- (b) snapshot cadence vs quota if equipment items ever join.
- (c) placeholder thresholds need tuning on more than Iron.
- (d) storefront thresholds need a cross-item seller census: pull
  `username=` for the top sellers seen in the material sweep.
- (e) does the averages feed include sold-out rows? Compare its
  `listings_count` with our active count per tier.
- (f) AI parsing of titles/descriptions for lot quantity and cross-tag
  detection — cost per new listing vs the unpriceable tail it saves.

## 6. Related, not this feature

- `terminal_commodity_prices` (every kiosk, synced since day one,
  unconsumed) → where-to-sell advisor (008 F3). UEX also has
  `terminals_distances` / `orbits_distances` — the real answer to
  "X Gm away" for terminals.
- UEX listing linkage (008 F2, per-user `secret_key`).
- Trade masks (008 F1), price history charts (F4).

## 7. Evidence

Raw pulls live in session scratchpads only: `hist5918.json`
(2026-08-22); `marketplace_listings_id_item_5918.json`, `mix.json`
(username=<handle>), `hist_recent.json` (date_start=2026-08-21), all
2026-08-23. Re-pull any time with

```
curl -H "Authorization: Bearer $UEX_API_TOKEN" -A bosun \
  https://api.uexcorp.uk/2.0/marketplace_prices_history?id_item=5918
curl -H "Authorization: Bearer $UEX_API_TOKEN" -A bosun \
  https://api.uexcorp.uk/2.0/marketplace_listings?id_item=5918
curl -H "Authorization: Bearer $UEX_API_TOKEN" -A bosun \
  https://api.uexcorp.uk/2.0/marketplace_listings?username=<handle>
```
