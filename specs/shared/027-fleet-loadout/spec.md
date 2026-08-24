# 027 — Fleet stage 2: ship page + loadout ↔ Stash

**Status**: approved 2026-08-23 · **Scope**: shared (data-sync + web) ·
builds on 013 (registry), 025 (import). Fleet itself is still held
back from the changelog.

## Why

A registry of hulls is a list. The thing people actually want to know
is "what is on my ship" — and, for the crafter, "where is my q950
shield". Bosun must answer without forcing inventory noise: a loadout
is a configuration first, an inventory link second.

## What

- **Ship page** (`/fleet/:shipId`): a big hero shot, the header (model,
  optional title — editable here, not on the cards — manufacturer ·
  role · size), **base stats** on the left, the **loadout** on the
  right. Remove lives here too.
- **Loadout**: the hull's hardpoints grouped by type. Editable
  component ports (shields, power plants, coolers, quantum drive,
  radar, gun mounts) take either
  - a **Stash part** — one unit moves aboard (its location becomes the
    ship) and the port links it; it stays on the Stash grid and its
    location breakdown reads "aboard ‹ship›"; or
  - a **loose part** from the game library — nothing tracked, nothing
    reserved.
  Other ports list their stock item read-only.
- **Unequip** a stash part → pick where it goes; the unit moves there.
  Loose parts just clear. Either way the port shows stock again.
- **Remove ship** is refused while any stash part is aboard; the page
  says how many.
- **Game library**: the catalog gains every wiki item of the editable
  port types (list payload, no enrich), so a bought or looted part is
  always offerable.

## Out of scope (v1)

Missiles, gimbals/turret bases, armor, paints, the nested mining-laser
and module ports (not in the wiki port data); loadout stats (power /
cooling budgets, DPS) — erkul and spviewer exist; per-ship Fleet
cards showing the primary stat of equipped parts.

## 027e — share snapshots (2026-08-25)

Share links (027d) served live data. Decided: a link freezes a
snapshot at share time — `{ship, loadout incl. each crafted part's
slot mix}` plus the owner's catalog version — and the owner refreshes
it on purpose from the share dialog ("Update snapshot"; same slug).
The public page resolves items and stats against the pinned version,
ignoring the visitor's selection, so a posted link shows the same
numbers later. Owner handle stays live (a rename follows). Migration
00051: `fleet_share.{payload, game_version_id, snapshot_at}`,
`ship_snapshot(ship)` + `share_ship(ship, version, slug)` (invoker,
RLS-scoped), `shared_ship(slug)` returns the frozen payload.

Stopping a share (00052) is a tombstone, not a delete: the payload is
dropped, the slug and vehicle model survive, the public page says
"this <model> loadout is no longer shared" — no title, no handle —
and sharing again revives the same URL. Only deleting the ship
removes the row (nothing left to name → generic "no shared loadout").
