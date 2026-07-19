# 008 — Trade: pricing, assessment, and the trade ledger

## Why

The pipeline so far ends at "stored safely". A miner's loop doesn't —
excess goods get sold, either to commodity terminals or to other
players (UEX marketplace, Discord). Bosun should know what holdings
are *worth*, record what was actually traded, and keep holdings/
transits truthful when goods leave the fleet.

## What (stage 1 — this feature)

### Pricing data (UEX, synced ~every 12h)

Two price layers, synced by a scheduled job from the UEX API
(bearer token from the user's UEX "My Apps" registration; secrets in
.env + GH Actions):

- **Player marketplace** — `marketplace_prices_averages_all`: one call,
  all items, one record per (item uuid, UEX quality bracket 0–7,
  buy/sell): current/7d/30d rolling averages + `listings_count`.
  Averages are built from *active listings* (deal-level statistics are
  not public in the API) — `listings_count` is the confidence signal:
  below a threshold the price is shown greyed and assessment falls
  back to the terminal baseline.
- **Commodity terminals** — `commodities_prices_all` (every terminal's
  buy/sell price; kept per-terminal from day one — the "sell at Ruin
  for 120k vs haul to Stanton for 150k" tradeoff becomes displayable
  at a later stage) + `commodities_averages` (per-commodity averages,
  volatility) as the assessment baseline.

Latest values only in v1 (UEX's own week/month windows carry the
trend); own history tables are a recorded follow-up.

**Quality bracket mapping:** UEX brackets (0=Q0, 1=Q1–499, 2=Q500–599,
3=Q600–699, 4=Q700–799, 5=Q800–899, 6=Q900–949, 7=Q950–1000) differ
from the game's 8 tiers (T0 0–399 … T6 950–998, T7 999–1000). Holdings
store actual quality *values*, so mapping is value → UEX bracket
directly; q964 and q1000 share one market average (UEX's resolution
limit, accepted).

### The Trade section

New top-level nav entry **Trade**, router-based sub-tabs
(clarified 2026-07-19: **Market + Log**):

- **Market** — holdings-like table with quality/quantity distribution
  and pricing: per-unit (SCU) price and slot total per quality bucket,
  row totals, and the **assessed total of everything owned** in the
  tab's header (always visible). Bucket price = marketplace bracket
  sell-average when confident, else commodity terminal sell average.
- **Log** — the trade ledger: date, facility (`commodity` | `uex` |
  `discord`), optional peer handle (uex/discord), the goods list
  (quality/quantity, per-unit price, line amount) and the deal total.

### Sell / Buy popup

- **Sell** — strictly validated against a chosen stock source:
  a storage location (holdings) **or an active transit** (clarified
  2026-07-19: a transit may be intended for 2–3 separate deals, so
  partial subtraction applies to both source kinds). Quantities
  decrement the source; fully drained holdings rows are deleted;
  a transit whose cargo fully drains auto-completes. Unit prices
  prefill from the synced market data.
- **Buy** — acts like add-holding (validated subject/quality/quantity
  at a location) plus the trade record on top (facility, peer, price).

Both write a trade + its lines to the ledger.

## Stage 2 (separate feature — recorded for context)

- **Trade masks / policy per material**: e.g. "q330 → sell to
  commodity, q500–q747 → sell on UEX, q800 keep 4 SCU reserve & sell
  excess, q964+ hold". Augmented with warnings when a sale conflicts
  with wishlist needs.
- **UEX listing linkage**: the API exposes `marketplace_listings`
  (GET/POST) — a Bosun position could link to a live UEX listing and
  update availability on holdings/transit changes (e.g. transferring
  5 SCU to Everus bumps the listed stock there).
- **Where-to-sell advisor** over the per-terminal price data.

## Out of scope (recorded)

- Own price history tables (UEX rolling windows suffice for v1).
- Deal-level (negotiation) statistics — not public in the UEX API.
- Editing past trades (v1: create + delete own).
- Currencies other than aUEC.
