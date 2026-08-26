# Feature 016 — Patch roll (patch reality for the ledger)

**Scope:** web · **Status:** implemented · **Created:** 2026-08-12

## Why

Bosun runs on patch **data** (versioned catalog snapshots, every
holding and trade stamped with `recorded_build`) but ignores patch
**reality**: a minor SC version (4.9 → 4.10) wipes part of the player's
possessions and consolidates the rest. After every patch the ledger
silently drifts from the game until the user hand-fixes dozens of
holdings. The app should instead *roll* the patch: one guided dialog
that aligns Bosun with what the game just did.

## Game reality (user-reported, 2026-08-12)

What a minor patch does today, until CIG extends Long Term Persistence
(LTP) to resources:

- **Consumables are lost** — ammo, food, drinks.
- **Ores are lost** (raw and refined SCU materials). Buggy edges:
  Mole/Prospector bags with unrefined ore have been reported to
  survive — Bosun doesn't track bag contents, so irrelevant here.
- **Gems survive**, but quality re-rolls happen (bug): the user's
  40× q906 Feynmaline came out of a patch as 40× q880.
- **Crafted and shop-bought items survive** since 4.8 (the new LTP
  system) — bugs remain a possibility.
- **All location inventories reset.** Before first login the game
  forces the choice: a system, then a **major POI as primary
  residence** (Stanton: New Babbage, Lorville, Area18, … — stations
  like Tressler are not offered), then the character builder. Every
  surviving possession materializes in that residence's inventory.
  (Bosun's picker still lists all storage locations — Pyro and future
  systems keep their own rules — but the wording reflects that the
  game, not the player, frames the choice.)

Because the edges are buggy, the wizard **proposes defaults but lets
the user override per group** — Bosun records what actually happened,
not what the patch notes promised.

## Ubiquitous language

- **Patch** — a LIVE version rollout (the short version: "4.10").
  Build strings (`4.9.0-LIVE.12232306`) belong to a patch by prefix.
- **Patch roll** — the act of aligning Bosun's ledger to post-patch
  reality via the wizard.
- **Home location** — the location chosen at first post-patch login;
  every survivor lands there.
- **Survivor groups** — the wizard's checklist units: *materials*
  (SCU holdings, raw + refined), *gems* (item-kind mineables), *items*
  (crafted/looted/bought possessions).
- **Current patch** — the LIVE version Bosun believes the game is on;
  set by the wizard, drives stamping and demarcation.

## Patch feed (verified 2026-08-12; tightened 2026-08-13)

UEX exposes a public, unauthenticated endpoint:
`GET https://api.uexcorp.space/2.0/game_versions` →
`{"live":"4.9","ptu":"4.10.0"}`. Bosun already integrates UEX
(tools/data-sync bearer-token pipeline); this endpoint needs no token.

- The poll keeps a **rollout history**: every LIVE version ever seen,
  with when it landed (`pu_versions`, append-only). The newest row IS
  the current patch. **PTU is deliberately ignored.**
- Detection: when the feed's newest LIVE version is strictly newer
  than the profile's tracked patch, the site-wide warning appears and
  **stays until the user rolls** — no dismissal. Never roll
  automatically — the roll doubles as "yes, I logged into the game
  and picked my home location".
- The feed reports the short version, not a full build string; the
  wiki snapshot with the full build may lag by days. Patch identity is
  the short version; full build strings attach to it by prefix as they
  become known.
- No manual fallback (user call 2026-08-13): the banner is the ONLY
  entry to the wizard, and the roll's target is always the feed's
  newest LIVE version — never free text. A feed outage delays the
  banner by at most the polling hour.

## The wizard

1. **Trigger** — the persistent patch banner, and nothing else. Shows
   old patch → new patch (both fixed — the target is the feed's).
2. **Home location** — pick from storage locations (autocomplete, the
   crafting-dialog pattern).
3. **Survivor checklist** — per group, defaulted to game reality:
   - materials → **delete** (default on; the "ores are lost" rule).
     The option exists precisely because edge cases survive.
   - gems → **keep** (default), with a re-roll warning: after the
     roll, spot-check gem qualities in game — Bosun can't know what
     the patch re-rolled. Optional delete for the pessimist.
   - items → **keep** (default; LTP).
4. **Wishlist reset (optional)** — a patch restarts the race (see
   [patch-wipe dynamics]): offer to reset wishlist craft progress.
   Entries and presets are never deleted by the wizard. *(Exact reset
   semantics — progress only vs. also allocations-derived state — is a
   plan-time decision.)*
5. **Execute** — delete the non-survivors, move every surviving
   holding to the home location (existing merge semantics on
   collision), acknowledge the new patch as **current**. Deletions and
   moves flow through `holding_changes` (the audit trigger) — the roll
   is inspectable after the fact.
   - Moved holdings **keep** their `recorded_build` — it's provenance
     ("this gem's quality was recorded under 4.9"), which is exactly
     what the stale badges (below) need.

## Current patch — assigned, never chosen (user call 2026-08-13)

Today `recorded_build` stamps derive from the latest complete synced
snapshot — wrong for days after every patch. The profile's tracked
patch fixes that, but it is **assigned, not edited**: a new profile
silently adopts the feed's current LIVE version on first load, and
from then on only the roll moves it. No Settings field, no free text
— "huge freedom on patch rolls" was the design smell. All stamping
(trades, crafts, new holdings) prefers the tracked patch; unassigned
profiles (feed empty) fall back to the snapshot build.

## Trade log polish

- **Patch demarcation** — the log is time-ordered; insert a separator
  row where the build changes between neighboring trades: patch name +
  that patch's subtotal (buys/sells/net). The existing per-build chips
  fold into these separators.
- **Location filter** — trades already show their location; add it to
  the filter bar (autocomplete, same URL-backed pattern as the
  existing filters).

## Crafted items carry their patch

- Crafted holdings already stamp `recorded_build` at craft time —
  surface it: a patch badge on stash cards, styled subtle.
- The item configurator's craft dialog gets an **optional patch
  override**: dropdown of known patches + free text, defaulting to
  the current patch (covers "crafted this before I updated Bosun").
- Stash view: filter/group by patch (the "which of these predate the
  wipe" question). Wishlist **entries are not tagged** — only the
  items crafted from them (user call 2026-08-12).

## Non-goals

- No automation, no game-file reading — the feed poll is a plain
  public HTTP GET, the roll is user-confirmed.
- No tracking of vehicle bag contents (the Mole edge case).
- No desktop involvement; the wizard is web-only.
- No historical patch archaeology: the wizard aligns *forward*; past
  drift stays as recorded.

## Future: forced rolls (decided 2026-08-14, not yet built)

If the roll ever becomes mandatory, do NOT gate operations one by one
(per-button disabling grows with every feature and taxes each new
mutation forever). Instead **block the whole site**: one Layout-level
conditional renders a roll wall instead of the app while a roll is
pending, with the wizard inside it. Aggressive, but it fits the
pedantic house character ("the ledger is fiction until you roll"),
covers all future operations by construction, and stays O(1) to
maintain. Constraints when building it:

- **Fail open** — the wall rides the hourly feed; a feed outage or
  junk version must never brick the site (strictly-newer comparison +
  missing-feed = no wall).
- The wall blocks *reading* too; if that chafes, add a contained
  "browse read-only" escape hatch rather than softening the gate.
- The desktop refinery exception is free: desktop writes bypass the
  web UI entirely; only web-side *collection* stays behind the wall.

## Open questions (folded in when answered)

- Wishlist reset semantics (progress only vs. more).
- Whether the roll prompt should also surface on the desktop app later
  (out of scope here, noted for the shared backlog).

## 4.10 rollout notes (2026-08-26, pending in-game confirmation)

- **Home residence offers every system** (PTU 4.10 list, 2026-08-26):
  Stanton — Lorville, Orison, Area18, New Babbage; Pyro — Ruin
  Station, Checkmate, Orbituary; Nyx — Levski, People's Service
  Station Alpha/Delta/Theta/Lambda. Captured in
  `shared/vocab/residences.json`; the wizard offers exactly these
  (full storage pool only as a fallback when none match by name). The
  wiki has no amenities for the four Nyx stations, so the sync forces
  `has_storage` on residences.
- **Parts aboard ships — CONFIRMED 4.10 (2026-08-27)**: equipped
  components stayed on the hull, reachable through insurance. Crafted
  weapons survived. Ores gone as expected. Gems: no quality re-rolls
  this time, but extra Hadanite appeared at assorted qualities
  (Discord reports crafted gems being re-granted) — not something a
  roll can model; reconcile by hand in Materials afterwards.
- **Gap**: `roll_patch` (00039) treats a ship id as any other away
  location — the holding moves/merges home while its `fleet_loadout`
  row keeps pointing at it (or nulls out on merge-delete), leaving
  the ship page showing a stash-linked part that is not aboard, or a
  silently "loose" port. The roll needs an explicit "parts aboard
  ships" survivor group: *landed at home* (unequip all: holdings home,
  ports back to stock, loadout rows cleared) vs *stayed aboard*
  (untouched). Default = whatever 4.10 confirms; per-group override
  like the others. **Built 2026-08-27 (00053)**: `roll_patch` takes
  `p_parts_stay_aboard` (default true); the wizard shows the group only
  when something is aboard, ticked by default; unticking moves the
  units home and clears their loadout links. Receipt reports
  `aboard_kept` / `unequipped`.
