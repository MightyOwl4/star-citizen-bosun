# 033 — Trade round: one kind-aware trade box, Trade on every shelf

**Status**: specified 2026-09-03 (decisions agreed in chat) · **Scope**:
web only, no migration · touches Trade (008), Item trading (017 —
superseded by this), Storage nav (020), Logistics round (032).
Market listings (024) untouched by design.

## Why

Trade covers only part of the inventory. The buy picker offers the
curated crafting-material universe alone — no commodities, no items —
and while the sell list technically includes item holdings, it is an
unfiltered pile at a busy location. The schema has been ready since
00020 (`trade_lines`: material+SCU xor item+count) and the mutations
are subject-agnostic; the gap is the dialog. This round applies the
032 treatment to the trade box and opens both directions to
**everything the inventory handles**.

## Rules (user call, 2026-09-03)

- **One dialog, kind-aware** — the Sell/Buy dialog gains the storage
  kind switch (materials · stash · commodities, deselectable = all).
  No separate item-deals tab; 017's tab UX is superseded.
- **Buying crafted items is PARKED** — per-quality entry for a bought
  crafted piece adds too much complexity for now. Item buys land at a
  **fixed q500**: the loot/shop convention (shop items are q500 too,
  unlike commodities; q0 is irrelevant for items). Selling crafted
  items keeps working — the holding already carries its true quality.
- **Trade on every shelf**: Materials, Stash and Commodities carry a
  Trade button beside ⇄ Transfer; it opens the dialog on a **chooser
  screen** (Buy / Sell first step) with the shelf's kind preselected.
- **Commodity buys trade flat at q0** (the shop quality, 018/023
  convention); kiosk stock was already forced to q0.

## Ubiquitous language

Reuses 008 (facility, peer, trade log, rollback) and 032 (**kind** —
material / stash / commodity, one classifier). New: **chooser** — the
dialog's Buy-or-Sell first screen when opened from a shelf.

## Functional requirements

- FR-1: The sell stock list (location and transit sources) gets the
  032 treatment: kind switch + name filter; rows with a sell quantity
  entered stay on screen pinned above the list when excluded, and
  always submit.
- FR-2: The buy picker's pool follows the kind switch: crafting
  materials (curated universe, unchanged), commodities (the shelf's
  pool, fixed q0, SCU lines; piece goods hinted in the qty
  placeholder), items (the stash add pool — no dev artifacts, no gem
  twins; fixed q500, count lines, integer-ish qty, price per piece
  with UEX gear-bracket prefill). Nothing selected = all pools merged.
- FR-3: A mixed deal is legal — lines of different kinds in one trade
  (the schema always allowed it).
- FR-4: The dialog accepts `initialMode: null` and then renders the
  chooser screen; the Trade page's Sell…/Buy… buttons keep passing an
  explicit mode. Shelf Trade buttons open chooser + preselected kind.
- FR-5: Item lines flow through the existing paths untouched:
  `trade_lines` item+count rows, holdings/transit-cargo merge on buy,
  decrement + `tradeRef` channel on sell, rollback, trade log, 024
  market pipeline untouched (it reads UEX, never `trades`).

## Out of scope

- Buying crafted items at their real quality (parked; revisit with a
  quality-entry design).
- Any price feed for player-crafted goods (017 non-goal stands).
- Reserved-stock (wishlist) warnings on item sells — tracked by the
  wishlist-allocation-persistence idea, not this round.
