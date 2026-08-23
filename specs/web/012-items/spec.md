# Feature 012 — Items (owned-item inventory)

**Scope:** web · **Status:** specified · **Created:** 2026-07-21

## Why

The industry loop has a blind spot after crafting: materials are tracked
from mining through refining, storage, and transfer, but the moment they
become an *item* (crafted on a fabricator, or valuable loot picked up in
the field) the system loses sight of them. A 5M-aUEC sale of 1,000
crafted units happens entirely off the books today.

Items cannot reuse the Materials machinery as-is: they arrive by
looting as well as crafting, they carry wildly varying precise quality
values (fabricator output is a blended average like q977, not a tier
stop), and they are counted, not measured in SCU. The Materials display
and its trade representation don't fit.

## Ubiquitous language

- **Items** — the owned-item inventory context. Counterpart of
  **Materials**: the Catalog holds the game's items; the Items page
  holds *yours*. Used in nav, route, query keys, component names.
- **Entry** — one stock line: a specific item, at a specific precise
  quality, at a specific location, with a count.
- **Bracket** — a display band of quality values. Brackets are the UEX
  player-market bands, 1:1: ≤499, 500–599, 600–699, 700–799, 800–899,
  900–949, 950+. (Deliberately aligned so each bracket maps directly to
  synced market price averages — pricing in a later stage becomes a
  plain lookup.)
- **Craft** — recording a fabricator run: inputs consumed from
  Materials holdings, output entry created with its blended quality.

## Philosophy: cherry-picked, never blocking

This inventory is opt-in per item — nobody catalogs cheap commons. It
exists for valuable crafts destined for sale and rare loot. Because the
ledger is intentionally incomplete, **no flow may ever block on
inventory accuracy**: crafting proceeds even when tracked materials
don't cover the recipe (with a warning), sells proceed from whatever is
recorded. The system describes reality; it doesn't police it.

## Functional requirements

### FR-1 Items page
- New top-level page **Items** in the main nav, sibling of Materials.
- Dense, crafting-library-style table. One row per distinct owned item.
- Columns: item identity (name + taxonomy hints), then one column per
  quality bracket (≤499 · 500–599 · 600–699 · 700–799 · 800–899 ·
  900–949 · 950+) showing the **count** held in that bracket, summed
  across locations and precise qualities. Empty cells use the muted
  "n/a"-style treatment established on the crafting library.
- The ≤499 band is the "kind of not applicable" zone (degraded loot,
  q0-style oddities) — visually de-emphasized but present.
- Search + reusable faceted filter (type / subtype / class from the
  taxonomy), consistent with the crafting library filter.
- A row expands (or opens a detail affordance) to its constituent
  entries: precise quality, location, count — with edit/remove.

### FR-2 Entries are precise; display is bracketed
- Storage granularity is the **entry**: (item, precise quality 0–1000,
  location, count). Identical entries merge into one line.
- Quality defaults: crafted = the computed blended quality (editable at
  confirm time in case the in-game fabricator disagrees); looted or
  otherwise unknown = **500**.
- Items are location-keyed exactly like Materials holdings.
- **Context boundary:** catalog items that are commodities in disguise
  (gems — mapped to a mineable material) belong to the Materials
  context and never appear in Items, even though they are stored as
  item entries.

### FR-3 Craft
- The crafting detail page (configurator) gains a **Craft** action: the
  currently set per-slot qualities become the run's inputs.
- Confirm dialog shows: computed output quality (prefilled, editable),
  units crafted, the fabricator location (inputs are consumed and the
  output lands at the same place, like in game), and a consumption
  preview — each required ingredient with recipe quantity vs. tracked
  stock at that location.
- On confirm: required ingredient quantities are decremented from
  holdings at the fabricator location; the output entry is added there.
- Consumption only draws from stock whose quality matches the slot's
  configured quality (or unspecified-quality stock); other-quality
  stock is never silently eaten — it counts as untracked (warning).
- **Shortfall is tolerated**: missing or insufficient tracked materials
  produce a clear warning in the preview but never block the craft —
  whatever is tracked is consumed (down to zero), the rest is assumed
  untracked.
- Manual add (loot path): from the Items page — pick any catalog item,
  quality (default 500), count, location.

### FR-4 Trade integration
- A sell draws from concrete entries (precise quality + location), so
  the trade line records the exact quality sold. Stock validation
  mirrors the materials sell (can't sell more than the entry holds).
  Since sells are stock-driven (inherently validated), items appear in
  the same sell picker as materials, visually sectioned — one deal can
  mix both.
- Buying gets the separation: the buy form — where free-form inputs
  live and the mess risk is — gains a distinct **Items mode** (item,
  quality, count, price) separate from the materials form. Bought
  entries land in Items, symmetric with material buys.
- The **trade log shows both** material and item lines in one ledger.

### FR-5 Audit continuity
- Item entry changes append to the same tamper-proof change log
  mechanism Materials uses (created/updated/deleted with before/after
  quantities).

## Out of scope (this feature)

- Screen-capture recognition of the fabricator screen (future desktop
  feature; the manual Craft flow is its landing zone).
- Pricing, valuation, and wishlist linkage for item entries (the
  bracket↔UEX alignment is the groundwork; a later stage joins prices).
- Item transits/logistics (the cargo model already permits items;
  surfacing them in Logistics is deferred).
- Any notion of item condition/durability or attachments/loadouts.

## Resolved clarifications (2026-07-21)

1. Craft consumes materials from holdings, tolerating shortfall with a
   warning — never blocking. (Chosen over record-only and strict.)
2. Brackets are UEX bands 1:1, including the 900–949 split, for free
   price lookups later. (Chosen over the merged 800–949 ladder.)
3. Items are location-keyed like Materials. (Chosen over global counts.)
4. Items is its own top-level page, not a Materials tab.
5. Name: **Items** — the deliberate counterpart of Materials; the
   Catalog-vs-owned distinction follows the same rule Materials already
   set.
