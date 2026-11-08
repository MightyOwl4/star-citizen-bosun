# 039 — Lens rule grammar: sell the excess, keep some of each

**Status**: CLARIFIED 2026-11-06 (razor-tested: windowed reserve over
split-quality stock — engine answer confirmed as spec'd) · **Scope**: shared —
the rule engine (`lensExposure`) is consumed by web today and by the
037 harbor-watch daemon tomorrow; the feature itself is web UI + one
migration. Born from a usability session (2026-11-06): two real
lenses the current grammar cannot say without contortions.

## What & why

021's rule grammar phrases every quantity from the outbound side
("expose up to N") and every subject as *one material or everything*.
Field use surfaced two archetypes that fight this:

- **The seller.** The dominant trade intent is "sell my excess over
  a reserve" — the number in the player's head is what they *keep*,
  not what they provide. Today that takes a keep+expose pair: one
  intention split across two rows that silently fall out of sync
  when either is edited.
- **The just-in-case shelf.** "Sell anything 900+, but keep me 0.5
  of each material, some mid quality, no plan" — a generic hedge
  (Iron for integrity fodder being the canonical case). Today a
  generic reserve quantity drains as a single pool across the whole
  shelf: "keep 0.5" locks half an SCU of *one* thing and leaves
  every other material bare. Expressing "of each" means one keep
  row per material, which defeats the point of a generic rule.

Four small grammar additions cover both, with no new rule kinds and
no rule-interaction machinery:

1. **`all-but` mode on expose.** The quantity on an include rule
   becomes switchable: *budget* ("expose up to N", today, default)
   or *all-but* ("expose everything this rule matches except N").
2. **`each` scope on reserve quantities.** *Total* (today, default:
   the quantity drains across all matching stock) or *each* (the
   quantity applies per material independently).
3. **Category subject.** A rule may target a material category —
   the minerals shelf (refined ship-mining output) or the hand/ROC
   harvestables, the same crafting-family split every shelf view
   derives via `craftingFamilyFor` — instead of one uuid or
   everything. (Corrected post-implementation: the raw
   `materials.category` tokens are NOT usable here — 'Ore' marks
   unrefined ores, which never appear in traded stock, and 'Mineral'
   straddles refined minerals and gems. Stored values are the family
   keys `mineral`/`hand`.)
4. **Multi-subject rules.** A rule may target a *set* of materials
   ("Savrilium and Stileron"), not just one.

The grammar in use, each line ONE rule:

| Intent | Rule |
|---|---|
| sell excess, keep the good stuff | expose · everything · 700–1000 · **all but** 0.5 SCU **each** |
| FS-400 insurance | keep · **Savrilium, Stileron** · 900–1000 · 1 SCU **each** |
| just-in-case shelf | keep · **all mineables** · 500–700 · 0.5 SCU **each** |
| iron laziness hedge | keep · Iron · 700–800 · 1 SCU (expressible today; unchanged) |

## Semantics locked (2026-11-06, with the user — do not revisit)

1. **All-but withholds the BEST N.** Consistent with how reserve
   drains today, and matching the intent (a personal reserve wants
   the best kept). The withheld N is *protected* from the rest of
   the chain — the rule performs a rule-local withhold at its chain
   position, then exposes the remainder. A broader expose further
   down can NOT grab the N back; "all but 2" means 2 stay home, full
   stop. Trace shows both steps under the one rule's index
   ("withheld 2.0 · exposed 6.4"), so the preview still reads as a
   single decision.
2. **No drain-direction flag.** Considered ("don't waste my q1000"),
   dropped after the drill-down: protective rules arrive *tailored*
   (specific subjects, best-in-range is exactly right) and generic
   rules arrive with explicit coarse quality bands where any pick
   inside the band is fine. Best-quality-first stays the one and
   only drain order.
3. **No shared-budget rule groups.** The conjunction machinery
   (grouped rules drawing one pooled quantity) waits for a concrete
   lens that cannot be written without it. `each` + categories +
   multi-select cover every case raised.
4. **The unit rule.** SCU and pieces never convert. A quantity is
   interpreted in each matched row's *effective unit* (gems count as
   pieces regardless of the stored kind marker, as everywhere since
   0.9.0). Then: `each` scope is always legal — "keep 0.5 each"
   means 0.5 SCU for SCU materials and 0.5 pcs for gems, which is as
   vague as the intent it serves. `total` scope and the all-but N
   are only legal when the rule's match is unit-homogeneous (single
   subject, single category, or a multi-select that doesn't mix
   units) — the editor enforces this, the engine guards it.
   Category selection mostly dissolves the problem by itself: the
   Ore/Mineral boundary is approximately the SCU/pieces boundary.
   (Corrected post-implementation, 2026-11-07: the all-but N never
   pools at all — the lock is per material, always. A pooled "best N
   across the match" scattered the withheld slice over every matched
   lane, which is no lock anyone wants; per-material locks also make
   the mixed-unit question moot for all-but, so the engine guard and
   the editor's mixed-unit lock went away with it. `total` remains a
   reserve-only scope and keeps its 021 freedom there.)
5. **Categories resolve at evaluation time** against the current
   game version's catalog. A category rule automatically covers
   materials CIG adds next patch — for a just-in-case rule this is
   the desired behavior, and something a uuid snapshot can never do.
   (Deliberate consequence: a category rule's exposure can change on
   a version bump with no edit to the lens.)
6. **Storage stays version-free.** Subjects remain FK-less, as
   holdings: multi-select is a `uuid[]` column, category a text
   column; exactly one subject shape per rule (uuids, category, or
   null = everything). Share-link payloads are computed exposure and
   do not change shape; org contribution flow is untouched.

## Non-goals

- No boolean algebra over rules, no groups, no rule references.
- No drain-direction control (see locked 2).
- No SCU↔pieces conversion, ever.
- No item (stash) categories — this round is materials-only; item
  subjects keep today's single-uuid shape.
- No changes to chain order, `final`, wishlist-first, or any 021
  semantics: the four additions are strictly additive, and every
  existing lens evaluates byte-identically (all new columns default
  to today's behavior).

## Clarified (2026-11-06, with the user)

1. **All-but supports `each` in v1.** The one-rule trade lens
   ("expose everything 700–1000, all but 0.5 each") ships.
   (Superseded 2026-11-07: all-but is `each` always — locked §4.)
2. **Mixed-unit multi-select: allow, force `each`.** The picker
   accepts a mix of SCU and piece-counted subjects; the scope toggle
   locks to `each` (or uncapped) with a hint why, and `total`
   re-enables when the selection is unit-homogeneous. (For all-but
   this is now moot — its lock is per material regardless of units;
   the pinned `each` on the row says so.)
3. **Categories: just the two.** The minerals shelf (`mineral`) and
   harvestables (`hand`), matching the Materials view grouping — the
   crafting-family keys, not raw taxonomy tokens. The raw taxonomy
   can surface later without schema change.
4. **`subject_uuid` migrates into the array.** One subject
   representation: null/empty = everything, one element = today's
   single subject. Single-UPDATE backfill, then the column drops;
   engine and editor read one field.
5. **Shares never hint at withheld reserves.** A share shows what IS
   exposed, never what isn't — consistent with the project's privacy
   posture.
