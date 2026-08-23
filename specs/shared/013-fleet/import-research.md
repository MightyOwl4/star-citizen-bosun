# Fleet import from RSI hangar — research report

**Date:** 2026-07-21 · **Status:** banked for a future stage (not
scheduled). How hangar.link, FleetYards, and friends sync a player's
fleet, and what Bosun should do when we pick this up.

## Ground truth

**RSI/CIG offers no official API for hangar contents.** Every tool
works off the authenticated My Hangar page
(`robertsspaceindustries.com/account/pledges`). Three patterns exist:

1. **Local extension → file export → manual upload** (the classic).
   HangarXPLOR (and heirs: Hangar Export, "Hangar Extension") run as
   content scripts on the pledges page, DOM-scrape pledges/ships/
   buybacks, and export CSV / JSON / the community-standard **"Hangar
   Transfer Format" (HTF)** consumed by starship42, myfleet.gg, etc.
   hangar.link accepts this JSON as its import. Data never leaves the
   user's browser until they upload the file themselves.
2. **Bridge extension** (FleetYards — the elegant one; source read at
   github.com/fleetyards/sync). The content script runs on
   *fleetyards.net*, not RSI; the web app drives it via postMessage.
   The background script reads the user's **`Rsi-Token` cookie** (never
   credentials), calls `/api/spectrum/auth/identify` to confirm the
   handle, then GETs `/account/pledges?page=N` as raw HTML with the
   user's session and hands it back to the app to parse. Still HTML
   scraping underneath — just zero-click for the user.
3. **Public-profile handle grab** (HubCitizen style): bounce to the
   public citizen page to verify identity only. Not hangar data.

Nobody handles RSI credentials. Tolerance signal is strong: HangarXPLOR
is ~10 years old and CIG hosts extension announcements on its own
Community Hub. Same "grey zone resolved" posture as the scmdb sink.

## StarJump FleetViewer as a source (probed with a real export)

`STARJUMP_FleetViewer.json` (fleetviewer.link, `type:
starjumpFleetviewer, version: 1`) is a canvas/scene file whose SHIP
items carry a clean **`shipSlug`** (+ `variantSlug`), a `defaultText`
label (custom name candidate), and layout noise we ignore. Duplicates
are repeated items. Easiest of all formats to parse — slug-keyed, not
pledge-name-keyed.

Match test against our synced vehicles catalog (295 hulls): **15/19**
resolve with a dash-insensitive normalizer (`zeus-mkii-es` ↔ "Zeus Mk
II ES" needs dash-free comparison). The 4 misses (Liberator, Arrastra
+ variant, Galaxy) are **concept ships absent from the wiki dataset** —
any importer must import-what-matches and report the rest, never assume
full coverage.

## Matching rules

- Normalize dash-free lowercase; compare against vehicle name AND slug
  tail (wiki slugs are `mfr-model`, StarJump's are bare `model`).
- **Variant collapse (domain rule, see memory `wikelo-variant-ships`):**
  Wikelo/collector reward variants ("Zeus Mk II ES Wikelo Work
  Special", `…-collector-indust` slugs, often `production_status`
  null) are functionally the base hull. Resolvers collapse to base
  (prefer flight-ready, shorter slug); pickers should hide variant
  rows entirely. The one functional delta — better stock components —
  is preserved in `vehicle_ports` if the loadout stage ever cares.
- Catalog has duplicate display names (two "Zeus Mk II CL" rows), so
  name matches need the same base-hull tiebreak.

## Recommended shape when we build it

- **Stage A — file upload, no extension.** Integrations-style page
  (screenshot-guided, average-Joe, like the scmdb one). Accept:
  StarJump FleetViewer JSON, HangarXPLOR HTF, Hangar Export JSON.
  Per-format adapter → shared resolver (`ship identity → vehicle
  uuid`) → **import preview** (matched list / unmatched-with-reason
  list) → creates fleet entries; `defaultText`/pledge name feeds the
  custom name where present. Zero ToS exposure — the user brings a
  file their own extension produced.
- **Stage B (only if upload friction proves real): own bridge
  extension** à la fleetyards-sync. Real cost: extension dev + store
  review + parsing RSI's pledge HTML (breaks on redesigns).
- **Never:** asking for RSI credentials, or automating login.

## Open questions for the spec, when its time comes

- Re-import semantics: merge vs replace (probably scmdb-sink-style
  reconcile: adds + removals, custom names preserved).
- Pledge packages (HTF) contain multiple ships; upgrades change the
  effective hull — HangarXPLOR resolves upgrades in its export, HTF
  parsing should trust that.
- Whether imported ships get a provenance marker (e.g. "from StarJump
  import") for later re-sync UX.
