# Bosun 0.17.2 — A fair swap

*2026-12-05*

## Fleet & Locker

- Equipping a stash part straight over another stash part is now a
  swap: the part that comes off lands where the new one came from,
  the way the game drops it into local inventory. Before, the old
  part stayed "aboard" with no port pointing at it — Stash said it
  was on the ship, the ship page showed only the new one, and the
  hull could not be removed. Worn gear in the Locker follows the same
  rule.
- A replacement with nowhere to send the old part — a library pick,
  the hull's stock part, a unit already aboard or already worn —
  waits for an unequip: those picks are greyed out in the equip
  dialog and say which part to take off first. The swap runs
  server-side, whole or not at all.
