# Tasks: Material Inventory Core

Status legend: [ ] todo · [x] done · [~] in progress.

## Phase 1 — Schema

- [x] T01 Migration 00006: users (+ seeded dev user), holdings with
      (subject XOR, location, quality) + UNIQUE NULLS NOT DISTINCT merge
      key, holding_changes + SECURITY DEFINER audit trigger, dev-mode
      RLS (loudly marked for OAuth-feature lockdown).
- [x] T02 Migration 00007: quality stored as actual in-game value
      (0–1000), per user clarification (gems quantized on same scale;
      blended qualities exist only on crafted outputs).
- [x] T03 Integration tests in the pg harness: trigger audit rows,
      merge-key nulls-not-distinct, subject/unit consistency (14/14
      with 001 suite).
- [x] T04 (001 side-quest) material_quality_tiers synced from
      quality_quantized_values — per-ore constants verified (Agricium
      346…1000); hosted re-synced.

## Phase 2 — Web data layer

- [x] T05 lib/session.ts mock session (seeded dev user via env).
- [x] T06 lib/api/inventory.ts: useHoldings, useUpsertHolding
      (merge-on-entry sums quantities), useSetHoldingQuantity,
      useDeleteHolding, useQualityTiers.
- [x] T07 computeHaveNeed (the 002→003 contract): SCU vs count, raw
      never counts as refined, refinableRaw via refines_to, optional
      location scope — unit tested.

## Phase 3 — UI

- [x] T08 InventoryPage: add form (fuzzy subject + quality picker from
      synced tier constants + fuzzy location + qty), by-location /
      by-material views, kind filters, inline qty edit, delete, legacy
      fallback for records missing from the selected version.
- [x] T09 CraftingPage: have/need chips per ingredient (+refinable raw
      hint).
- [x] T10 Nav + route wired.

## Phase 4 — Verification

- [x] T11 Web 9/9 tests + build green; hosted E2E proven: holding
      created via REST as dev user, audit row written by trigger.

## Follow-ups

- [ ] T12 OAuth feature prerequisite: replace dev RLS policies with
      auth.uid() ownership; providers Google + Discord (no email regs);
      RSI via handle verification (no public OAuth).
      → PROMOTED to feature 006 (specs/shared/006-accounts-auth-lockdown/,
      outlined 2026-07-18): full lockdown list, RLS audit test, desktop
      PKCE login. Implement 006 before any public registration.
- [ ] T13 Quality data for gems/hand-minables (item-kind ingredients):
      find/sync their quantized constants so the picker covers them.
- [ ] T14 Refine-or-not helper (secondary function of quality tiers) —
      belongs to the refinery/pipeline feature.

## 002b — Composition & Crafting Materials view (user feedback)

- [x] T15 Migration 00008: holding_compositions (m:n, independent
      0–1000 qualities, cascade, dev RLS), materials mineable flags,
      items.commodity_uuid.
- [x] T16 Pipeline: sync has_ship/fps_mineables; item↔commodity link
      extracted from resource_container.default_composition (dominant
      weight); fingerprints updated; tests green.
- [x] T17 Web: aggregateCraftingMaterials (unit tested: tier bucketing,
      gem join via link, zero rows), CraftingMaterialsView as default
      Inventory tab (per-tier columns w/ quality values, expandable
      per-location detail), undercover CompositionEditor on item rows
      (display quality = composition mean).
- [~] T18 Hosted re-sync with corrected item-commodity extraction.
