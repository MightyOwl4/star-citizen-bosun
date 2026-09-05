# 034 — Gear ports: armor mounts, weapon rails, backpack slots

**Status**: implemented 2026-09-05 (data groundwork; UI is a later
feature). **Why now**: preparation for the FPS section — before any UI,
the dataset must answer "how many mounts does my armor/backpack have?"

## What & why

The game gives personal gear the same designated-slot treatment ships
get: an armor core carries typed, size-ranged ports (stocked-weapon
slots, magazine and grenade attach points, a backpack port with a size
range, gadget slots); backpacks and undersuits carry their own; FPS
weapons carry attachment rails (optics/barrel/underbarrel/magazine).
The wiki item detail payload exposes all of it in the same `ports`
shape the component catalog already uses — but Bosun only banked ports
for ship components (027b), so the site cannot answer mount questions
for gear.

## Decisions

- Every enriched item's typed ports are banked, not a curated gear
  subset — the extraction is uniform and future sections (weapon
  attachments) ride for free.
- No schema change: rows land in the existing `item_ports` table.
- The current complete snapshot is retrofitted in place (immutability
  yields, as with `sync:crafting`): a re-runnable backfill that only
  replaces rows for items whose detail fetch succeeded.
- Untyped ports (skeleton bones) stay excluded, matching the 027b rule.
