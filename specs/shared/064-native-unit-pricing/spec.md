# 064 — Native-unit pricing: the market prices a good in the unit it is counted in

**Status**: spec signed off 2026-12-17, plan + tasks 2026-12-17 —
in implementation · **Scope**: shared — the market sync first;
web and MCP only as far as a label must not lie · Builds on 024
(market listings); prepares the stash-trade integration (050/051, 017).

## Why

024 normalises every listing to a price **per SCU** and drops what it
cannot normalise as *unpriceable*. For refinery ore that rule is
deliberate and stays: UEX puts `unit` on every listing by default, an
ore seller means a box by it, and the box sizes sit in free text
("2 boxes of iron 1000q — 1.159 SCU and 0.150 SCU"). No rule reads
that reliably; guessing would poison the estimate.

The hole is that the same rule lands on goods the game counts in
pieces. A gem listed per `unit` is already priced exactly — there is
nothing to normalise — and it is thrown out with the ore boxes.

Measured on prod, 2026-12-15 (history since 2026-07-23):

- 5,208 of 7,762 listings (67 %) are priced per `unit`; 1,564 listings
  are classed *unpriceable*.
- 14 materials with five or more listings have **no estimate at any
  quality, ever**. The largest: Carinite (Pure) 590 listings, Hadanite
  390, Feynmaline 341, Dolivine 339, Aphorite 280, Beradom 146,
  Glacosite 142. Sadaryx (433) and Janalite (229) have one cell each.
- Dolivine T4–T6 in 4.10.3: 92 listings, zero estimates. Read by hand
  the history gives a clear answer per piece — q886 30–40k, q901
  65–100k, q957 500–800k and rising.

The Stash is next in line. Items are counted in pieces by definition
(012), and a market model that can only say "per SCU" has no place to
put a pistol's price.

## Ubiquitous language

Adopted (user, 2026-12-15):

- **Native unit** — the unit a good is counted in when a player holds
  it: **SCU** or **piece**. One answer per good, the same everywhere.
- **Piece good** — shorthand for "a good counted in pieces": a gem, a
  hand-gathered plant, a pistol. Its opposite is SCU cargo.
- **Per-unit price** — a price in a good's native unit. "Per SCU"
  becomes one case of it.

## What

### One answer for "what is this counted in?"

Decided in one place, read by the sync, the web app and the MCP
server (user, 2026-12-15):

- A mineable that **goes through the refinery** — the ore and what it
  refines to — travels in boxes: **SCU**.
- Every other graded material (the gems) is a **piece good** —
  Carinite (Pure), Jaclium (Ore) and Saldynium (Ore) included: the
  Discord market lists all three in units (user cross-check).
- Flat commodities keep 023's rule: hand-gathered or on the curated
  list is a piece good, the rest is SCU cargo.
- Every Stash item is a piece good.

### Listings are normalised toward the native unit

- **Piece good, listed per unit** — the price is the per-unit price.
- **Piece good, listed as a lot** (pack, set, stack, box, "x33") — the
  announced piece count is read from the text and the price divided;
  no count, no price: *unpriceable*, never guessed.
- **Piece good, listed per SCU** — no honest conversion: *unpriceable*.
- **SCU good** — exactly as 024 has it, `unit` rows included.

The sanity band, the reliability tiers, the sold-out rule, the
patch-aware blend and the long-term benchmark apply unchanged,
measured in the good's native unit. Exact-quality grain is never
pooled.

### Storefront verdict: loosened, full revisit postponed

024's verdict is too eager for today's market (user, 2026-12-15). One
listing held at one price across the patch start flags the seller, and
so does merely being active — five items and ten listings, which
quality segregation alone produces for an ordinary miner. Either flag
removes all the seller's listings: 589 of 2,153 accounts today.

- **A long-lived listing is fine on its own.** A slow-moving good at a
  fair price sits for weeks, and UEX approves edits slowly (minutes for
  supporters, one to three hours or more otherwise), which teaches
  sellers to leave a listing alone. It is neither excluded nor a mark
  against its seller.
- **Breadth leaves the verdict.** Items and listing counts stay as
  recorded figures only.
- **An account is ousted** only when stale listings — one price from
  before the patch start until now — are a large part of what it
  lists: at least ten, and at least a third of its listings (the
  user's measure, "10 of 30"). The aim is the few orgs that run
  storefronts.
- The sold-out-share rule and the curated allow/deny list stay.

This is a loosening, not a strategy. The full re-evaluation of the
storefront rules, against how prices move now, is postponed (below).

### Buy orders that name one tier

A buy order whose text states a quality range lying inside **one**
tier ("WTB 800q–899q") is a standing bid for that tier, kept as
evidence beside the tier's cells. A range across tiers ("500–700")
says nothing about which tier was priced and stays out, as today. A
bare quality on a round number, with no range in the text, is not
read as a range. A tier bid is never folded into an exact-quality
estimate.

### Every estimate says its unit

An estimate, a daily stat and a benchmark each carry their unit. The
sync is the deliverable; the Trade view and MCP `price_estimate` read
the same numbers the day they appear, so they must name the unit
rather than say "per SCU" over a per-piece price. Nothing else in
either changes here.

### History is recomputed, not restarted

Piece goods get their daily stats, estimates and benchmark from the
whole kept history on the first run.

### The Stash is covered by the model, not yet by the data

Stash items have a native unit in the same single answer. Pulling UEX
listings for items is not part of this feature.

## Out of scope — and what follows

- **Reading listing text with an agent.** The honest fix for ore
  listed per `unit`, multi-quality listings ("957Q, 886Q, 742Q") and a
  sharper storefront verdict. Volume is small — about 64 new listings a
  day, 164 characters each, read once — but it is its own feature with
  its own cost and trust questions (024's open question f).
- **Re-evaluating the storefront strategy** from scratch — what a
  storefront is in today's market, and which signals still tell one
  from an honest slow seller. Postponed by the user, 2026-12-15.
- **A market read per cell.** The table shows one number; the history
  holds more: the range of live asks, the prices stock last ran out
  at, the direction over the patch, standing bids. A later feature.
- Wishlist craft-vs-buy, estimated balance (061) and bundle price
  (047) adopting per-piece estimates; item listings; the stash-trade
  integration; set and kit pricing.

## Done when

- Dolivine q886, q901 and q957 carry per-piece sell estimates inside
  the hand-read ranges above, or a glyph where the kept listings are
  too few — with honest counts either way.
- Every piece good with history gets the same treatment.
- An SCU good's estimate moves only where the loosened storefront
  verdict returns listings to it — never through unit handling.
- The Trade view and the MCP answer name the unit of every price.
