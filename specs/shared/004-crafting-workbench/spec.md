# 004 — Crafting workbench (shared: pipeline + web)

## What & why

The Crafting tab becomes a **Library**: every craftable as a table row
(name, type, subtype, classifier, grade, size, ingredient columns with
affected properties, craft time), with filters. Clicking a row opens a
**details page** modeled on scmdb's fab page — named ingredient slots
with ore quality sliders and live property-modifier readouts, product
stats, dismantle-blacklist warnings. Bosun's own twist: **nameable
per-item presets**; one can be marked default and pre-loads the slider
values when the page opens.

## Clarifications (answered 2026-07-19)

- Library-first; quality calculator = the sliders on the details page.
- Craft ×N / multi-recipe aggregation → the wishlist/cart feature, not
  here. Same for "where to mine what's missing" and location awareness
  ("you will likely collect what's necessary to craft").
- Slider modes: **snap** (positions = the ore's quality tier constants)
  and **free** (continuous 0–1000).
- Stat effects sourcing: "can we get them from scmdb?" → yes — scmdb
  publishes its game-file extraction as public versioned dumps
  (robots.txt: "public, read-only catalog"); ingested with credit.
- Product stats: full, from the scmdb item dumps.

## Requirements

- FR-030: pipeline ingests the scmdb crafting dumps per sync run (one
  fetch, identifying UA, wiki sync never fails if scmdb is down):
  slot names, options (with min quality), slot modifiers
  (linear quality→multiplier curves + property key), property
  dictionary, dismantle meta/blacklist, flattened per-item product
  stats. GUID-joined to our snapshot; unknown refs dropped + counted.
- FR-031: item identity from wiki details (classifier, letter grade,
  size, type labels) replaces the blueprint-payload junk.
- FR-032: Library table with identity + ingredient/property columns and
  name/type/classifier/grade/size filters (word-start strict name).
- FR-033: details page — identity header, dismantle warning, snap/free
  sliders per slot (min-quality floor enforced), modifier readouts
  (lerp of the curve at the chosen quality), grouped product stats.
- FR-034: craft presets — named per (user, item), unique name, at most
  one default; default pre-loads sliders; else sliders start at each
  ore's highest known tier constant.

## Non-goals

- Wishlist/cart, craft ×N, have/need against holdings (returns with the
  wishlist feature), absolute base→crafted stat computation (property
  keys don't map 1:1 onto item_stats keys yet — modifier readouts live
  on the slots).
