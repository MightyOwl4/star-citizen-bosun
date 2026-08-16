# Feature 015 — Wishlist (crafting plans, allocation, pricing)

**Scope:** web · **Status:** implemented (stage 1) · **Created:** 2026-07-22

## Why

The longest-promised feature in the repo: 001 built the data
foundation for it, 004 deferred craft ×N / multi-recipe aggregation /
have-need to it, 011 named it stage 2 — "the real prize". The player
plans crafts (what to build, at what quality, how many), sees what
their stock covers, what's missing, what the gap costs to buy, and
what the product is worth — including whether it's cheaper to just buy
the item than craft it.

## Ubiquitous language

- **Wishlist** — the planning surface. Own top-level page.
- **Entry** — blueprint × count × a **linked preset** (live reference:
  editing the preset moves the wishlist math; falls back to the
  default preset, then T3 baselines, when none is linked).
- **Tier** — entry importance: **must-have**, **desired**,
  **nice-to-have**. Entries order freely within a tier.
- **Claim** — one entry's need for one material at its configured
  quality (or range).
- **Offset** — a per-entry, per-material priority override (default
  0). For each material, claims allocate in **(offset DESC, tier,
  position)** order — a positive offset jumps that one material's
  claim ahead of every default-offset claim regardless of tier ("the
  first top-quality Hadanite is reserved for the A03 sniper, even
  though the A03 sits in tier 3").
- **Reservation** — stock allocated to a claim. Visible on the
  wishlist only this stage; trade-dialog conflict warnings are the
  008-stage-2 hook, later.

## Allocation rules (user-confirmed 2026-07-22)

1. Allocation runs **per material**, claims sorted by (offset DESC,
   tier, position within tier).
2. **Precise** entries consume stock at the exact configured quality
   only. (Unknown-quality material stock no longer exists — quality
   became mandatory, 00032.)
3. **Range** entries consume stock with quality within [min, max],
   **best first** (quality descending): holding 1 SCU q907 + 0.01 SCU
   q1000 against a 907–1000 range reserves the q1000 and fills with
   q907.
4. The projected outcome uses the real fabricator model: slot quality
   = quantity-weighted blend of the reserved mix.
5. What allocation doesn't cover is **missing**, priced for purchase.

## Pricing (user-confirmed)

- Per entry: the **product's market price** (the crafted item at the
  projected quality's bracket) next to the **cost of missing
  materials** — sometimes buying beats crafting, especially when mats
  don't come in small packs.
- **Range entries get a projection per click** — one row per snap stop
  inside the range (multi-slot ranges align by stop index): reserved
  stock toward that click, missing at that click's quality, buy cost,
  product value at the resulting blend's bracket.
- Buy prices resolve player-market bracket first, terminal fallback
  (mirror of the sell-side resolver).

## Functional requirements

- **/wishlist** top-level page (nav icon; the crafting family's
  --accent-wishlist finally means what it says).
- Three tier sections; entries move between tiers and reorder within
  one (up/down — no drag dependency).
- Entry card: product identity, linked preset (name, quality/range),
  count stepper, have/need per ingredient (reserved vs missing),
  missing-cost, product value, buy-vs-craft signal; range entries
  expand to the per-click projection table.
- Per-material offset editor on the entry (default 0, hidden until
  expanded — the power tool stays out of the way).
- **Add to wishlist** from the crafting detail page: uses the linked
  preset (prompts to save one when the configurator is unlinked).
- Deleting a preset never deletes entries — they fall back to the
  default preset / T3 baseline and show a "preset gone" hint.
- Totals: grand missing-cost across the wishlist, per tier.

## Out of scope

- Trade-dialog "sale conflicts with wishlist" warnings (008 stage 2).
- Where-to-mine-the-missing location awareness.
- Auto-deducting crafted output (the Craft dialog already handles
  recording; wishlist entries are plans, not work orders).
- Item-price comparison for blueprint-locked items with no market data
  (shows "no price" — never blocks).
