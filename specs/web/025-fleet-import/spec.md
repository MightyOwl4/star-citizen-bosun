# 025 — Fleet import (StarJump FleetViewer) + flight-ready only

**Status**: approved 2026-08-23 · **Scope**: web · Research:
`specs/shared/013-fleet/import-research.md` (2026-07-21).

## Why

People build fleets and like to show them; typing each hull into
Bosun is the friction that keeps the Fleet page empty. RSI offers no
hangar API and we will not touch credentials or run an extension
(research, option A). Most fleet-proud players already keep a
hangar.link canvas (the dominant tool now; fleetviewer.link, its
predecessor, wrote the same StarJump file — user, 2026-08-23); the
export is slug-keyed and trivial to read.

Concept hulls are cut (user, 2026-08-23): we cannot cover every
feature out there, and the vehicle catalog is game-file derived — a
hull exists for Bosun when it is flyable. This shapes both the picker
and the importer.

## What

- **Picker shows flight-ready hulls only**, and hides the collector /
  Wikelo / PYAM / Alliance reward variants (memory
  `wikelo-variant-ships`: functionally the base hull).
- **Import… on the Fleet page**: upload a `STARJUMP_FleetViewer.json`
  (hangar.link → Export). The dialog tells the user where the
  file comes from, reads it in the browser (nothing is uploaded
  anywhere), and shows a **preview**: hulls that matched (with how
  many will be added), hulls already in the fleet (count-based merge
  — two Prospectors in the file and one in the fleet adds one), and
  hulls that did not match with the reason ("not flyable yet" /
  "unknown"). Confirm adds the matched entries; the canvas label
  becomes the title only when it differs from the model name.
- Matching: `variantSlug`, `shipSlug`, then the label, normalised
  dash-free lowercase, against each flyable hull's name and slug
  tail — exact first, then prefix, then suffix; ties break to the
  shortest key; genuine ambiguity is reported, never guessed.
- Import-what-matches, report the rest. No provenance marker, no
  removals (re-import only ever adds the surplus).

## Out of scope

HangarXPLOR / HTF formats (adapter slot left open), an own bridge
extension, removals on re-import, concept hulls.
