# 007 — Logistics: materials in transit

## Why

Holdings model materials *stored safely at a location*. Reality has a
gap: cargo that is on the move — in a ship's cargo grid, or carried in
personal storage (gems fit well there) — is not safely stored anywhere.
It can be lost to a bad landing, a bug, or pirates. Today users either
leave such stock at the origin (wrong: it's not there any more) or
pre-book it at the destination (wrong: it may never arrive). The 005
refinery feature explicitly deferred this ("logistics"/in-transit
states planned); this feature builds the initial version.

## What

A **Logistics** section holding **transits**: procedures that carry a
set of materials from an origin to a destination without them being
safely stored meanwhile.

- A transit has: a **means** — `personal` (personal storage) or
  `ship` (cargo grid or ship storage); a free-text **carrier**
  descriptor of "where" the cargo physically is (e.g. the ship's name —
  no fleet management exists yet, so no validation); a strictly
  validated **origin** and **destination** (known storage locations);
  a **start date**; a list of **cargo** rows (material-or-item,
  quality, quantity — same shape as holdings).
- **Manual creation**: pick means, carrier, origin, destination; cargo
  is picked *from holdings at the origin* — quantities validated
  against actual stock and subtracted from holdings when the transit
  starts. (Clarified 2026-07-19: no free entry; the bulk-add dialog
  covers appearing-from-nowhere stock.)
- **From a refinery order**: transferring refined materials can target
  a transit directly instead of a storage location. Origin is the
  refinery station (known), so the user is asked only for the transit
  means, carrier, and destination. The order flips to `transferred` as
  with a normal transfer; the yields become the transit's cargo and
  never touch holdings at the origin.
- **Completing** a transit merges its cargo into holdings at the
  destination (same merge semantics as a refinery transfer) and closes
  it as `completed`.
- **Discarding** a transit (cargo lost) closes it as `lost` — the
  record is kept as loss history (clarified 2026-07-19: not deleted).
  Requires confirmation.
- **Listing**: transits render in a grid like the existing panels —
  date started, the transport (means + carrier), origin → destination,
  the list of materials, and actions (Complete / Discard). Closed
  transits (completed/lost) show muted, recent-first.

## Where it lives

Inside the **Materials** section as router-based sub-tabs (clarified
2026-07-19: transits are short-term state and the section would be
empty most of the time — not worth a top-level nav entry):

- `/materials/holdings` — everything the Materials page shows today.
- `/materials/logistics` — the transits grid + "new transit" flow.
- `/materials` redirects to `/materials/holdings`. Second-tier
  navigation is router-based per the established rule (refreshable).

## Out of scope (recorded)

- Fleet management / validated carrier entities — carrier stays free
  text until ships are modeled.
- Desktop capture of transit state — manual + refinery-sourced only.
- Loss statistics / insurance-style reporting over `lost` records
  (the data is kept so this stays possible).
- Partial completion (deliver some cargo, lose the rest) — v1 closes a
  transit whole.
