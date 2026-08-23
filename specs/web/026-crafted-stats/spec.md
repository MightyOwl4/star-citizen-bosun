# 026 — Crafted stats for every component + tiered stat priorities

**Status**: approved 2026-08-23 · **Scope**: web

## Why

The crafting detail page computed base → crafted → delta stats for
weapons only (`isWeapon` ← `fire_modes|0.name`); an FR-66 showed its
sliders and per-slot % rows but no numbers, although the data was
complete. And every recipe's properties were a flat list: the "first
property" was the headline and preset cards led with an average
quality that says nothing — for a mining laser the number is the
power; for a quantum drive people prioritise speed, efficiency is
nice to have, integrity is don't-care (or the opposite on a mil ship).

## What

- **Curated stat priorities** per output item type in
  `shared/vocab/crafting-stat-priorities.json` (wildcards like
  `Char_Armor_*`): primary / secondary / tertiary property keys.
  Unlisted keys are tertiary; unlisted types keep the old first-
  property rule. Hand-curated — argue in the file, not in code.
- **Crafted stats table for non-weapons**: a curated property →
  `item_stats` path map (Integrity → `health`, Max. Shield Strength →
  `shieldHealth`, Quantum Speed → `driveSpeed`, …) feeds the same
  table weapons have, ordered by tier with a tier mark (● primary,
  ○ secondary). Armor damage mitigation shows the % only until the
  multiplier relation is verified in-game.
- **Primary stat as the headline**: preset cards lead with the primary
  stat at the preset's qualities ("Max. Shield Strength 3,485"), the
  average quality demoted to a sub-line; per-slot % rows, Stash
  ingredient columns and wishlist ladders pick the headline by tier.

## Follow-up (not v1)

Per-user priority overrides (mil-ship integrity), loadout headlines on
Fleet cards once 013 stage 2 lands.
