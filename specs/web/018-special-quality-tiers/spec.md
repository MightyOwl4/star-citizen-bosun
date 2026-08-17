# Feature 018 — Special quality tiers (q500 dismantle, q0 shop)

**Scope:** web (pipeline + web, like 010) · **Status:** implemented ·
**Created:** 2026-08-16

## Why

Materials carry 8 discrete quality constants (T0–T7, the *gradation*)
synced per game version into `material_quality_tiers`. Two "magic"
quality values exist outside that gradation and are real, common stock
in the game — yet Bosun treats them as ad-hoc client hacks:

- **q500** — the quality of materials returned by dismantling
  **shop/loot items** at the fabricator. Today the quality pickers
  *reject* 500 for any tiered material, so recording dismantle output
  means fighting the validation.
- **q0** — shop/hauling/quest commodity stock. Today q0 is appended
  client-side to every tiered picker with no catalog backing.

Both are catalog facts — derivable from the synced game data — so they
belong in the snapshot, not in view code.

## Game reality

- Dismantling a **shop/loot** item returns the blueprint's dismantle
  materials at exactly **q500** (the 012 loot convention stems from
  the same game rule).
- **Field-verified 2026-08-16 (Coda Pistol experiment):** dismantling
  a **crafted** item returns the original *input* qualities, not q500
  — Aluminum 919Q / Hephaestanite 758Q / Iron 874Q went in and came
  back at those exact qualities, at ~half quantity (and the delivered
  amounts slightly undershot the dismantle screen's preview: 0.009 vs
  0.010 SCU). So "dismantled ⇒ q500" holds **only for shop/loot
  provenance** — wording anywhere in the app must say "shop/loot
  dismantle", never imply all dismantling yields q500. (CIG may later
  include crafted items in loot pools; the rule would then widen.)
- The wiki's per-blueprint `dismantle_returns` **already subtract
  CIG's dismantle blacklist** (fixture-verified: gems and Quantainium
  appear in ingredients but never in returns). The q500-capable set is
  therefore simply the union of resource-kind dismantle returns — no
  recipe-minus-blacklist arithmetic needed.
- Terminal/shop/mission commodity stock is always q0; any commodity in
  the wiki catalog can, in principle, show up at q0.

## Ubiquitous language

- **Gradation** — the T0–T7 per-material quality constants (one value
  per bracket), as synced from deposit data.
- **Special tier** — a quality stop outside the gradation, stored in
  the same table with a `kind` discriminator: `dismantle` (q500) and
  `shop` (q0). `kind = 'gradation'` marks the ladder rows.
- **Dismantle-capable** — a material that appears in any blueprint's
  dismantle returns; it can exist at q500.

## Decisions (user, 2026-08-16)

- **q500 derivation:** union of resource-kind wiki `dismantle_returns`
  across all blueprints. Cross-check against the scmdb dismantle
  blacklist: on overlap, warn and keep the row (the wiki is the
  authority; the check only surfaces feed contradictions).
- **q0 derivation:** *every* wiki-catalog commodity — deliberately
  including untiered gatherables (the Ranta Dung club), which then
  exist only at q0. That "only a shop row" shape is exactly the future
  "fits neither gradation" set.
- **Storage:** inside `material_quality_tiers`, sentinel tier indices
  (-1 = dismantle, -2 = shop) + a `kind` column with a pairing check.
  The PK and all gradation semantics are untouched.
- **Web scope this round:** quality pickers (bulk add, trade buys)
  offer/accept q500 for dismantle-capable materials and q0 per the
  shop rows; crafting slider stops and wishlist allocation stops gain
  500 where dismantle-capable. Per-tier **display** is untouched.
- Snapshots synced before this feature have no special rows; the
  client detects that (no non-gradation rows in the version) and falls
  back to today's exact behavior (ad-hoc q0 append, no q500 offer).

## Out of scope / future

- **q500 display column** — an optional column between the first two
  gradation columns in tier tables, plus a "collapse q500" switch that
  sums q500 stock into the neighboring tier and hides the column.
- **"Fits neither gradation" view** — a dedicated surface for pure-q0
  commodities (the Ranta Dung club: forage/vice/food gatherables).
- This round, q500 holdings still render inside the T1 bucket of
  TierTable/WTS aggregations (labelled with the T1 constant) — the
  display fix rides with the future column.
- Gradation-less materials keep the free 0–1000 quality entry in
  pickers (a strict `[0]` picker would break recording odd-quality
  stock).

## Known consequences

- The first sync after deploy marks nearly every catalog material as
  `changed` in `sync_changes` (each gains a q0 row). One-time churn,
  expected.
- The `--no-enrich` path produces *only* special tier rows (gradation
  extraction needs commodity details) — harmless, and consistent with
  that path's reduced fidelity.
